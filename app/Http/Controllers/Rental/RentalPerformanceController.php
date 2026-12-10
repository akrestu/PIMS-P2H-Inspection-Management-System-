<?php

namespace App\Http\Controllers\Rental;

use App\Http\Controllers\Controller;
use App\Support\RentalInvoice;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Kinerja vendor rental: ketersediaan unit (shift Ready ÷ shift terisi),
 * ketepatan kedatangan bus, keterlambatan, BD & tidak datang — per bulan,
 * dengan tren 6 bulan.
 */
class RentalPerformanceController extends Controller
{
    private const MONTHS = 6;

    public function index(Request $request): Response
    {
        $data = $request->validate(['bulan' => ['nullable', 'date_format:Y-m']]);
        $bulan = $data['bulan'] ?? now()->format('Y-m');
        $end = Carbon::createFromFormat('Y-m-d', "{$bulan}-01");

        $months = [];

        for ($i = self::MONTHS - 1; $i >= 0; $i--) {
            $m = $end->copy()->subMonthsNoOverflow($i)->format('Y-m');
            $months[$m] = RentalInvoice::forMonth($m);
        }

        $vendorNames = [];
        $trend = [];

        foreach ($months as $m => $rekap) {
            $point = ['bulan' => $m];

            foreach ($rekap['vendors'] as $g) {
                $id = $g['vendor']['id'] ?? 0;
                $vendorNames[$id] = $g['vendor']['nama'] ?? 'Tanpa vendor';
                $metrics = self::metrics($g['total']);
                $point["ketersediaan_{$id}"] = $metrics['ketersediaan'];
                $point["ketepatan_{$id}"] = $metrics['ketepatan'];
            }

            $trend[] = $point;
        }

        // Urutan vendor tetap (berdasar id) agar warna tiap vendor tidak berubah antar bulan/filter
        ksort($vendorNames);

        $current = $months[$bulan];
        $rows = collect($current['vendors'])->map(fn ($g) => [
            'vendor' => $g['vendor'],
            'unit' => $g['total']['unit'],
            'bus' => collect($g['units'])->where('unit.jenis_unit', 'Bus')->count(),
            'tagihan' => $g['total']['tagihan'],
            'selisih' => $g['invoice']['selisih'] ?? null,
        ] + $g['total'] + self::metrics($g['total']))->values();

        return Inertia::render('rental/performance', [
            'bulan' => $bulan,
            'vendors' => collect($vendorNames)->map(fn ($nama, $id) => ['id' => $id, 'nama' => $nama])->values(),
            'rows' => $rows,
            'total' => $current['total'] + self::metrics($current['total']),
            'trend' => $trend,
        ]);
    }

    /**
     * @return array{ketersediaan: ?float, ketepatan: ?float}
     */
    private static function metrics(array $t): array
    {
        $terisi = $t['ready'] + $t['bd'] + $t['tidak_datang'];

        return [
            'ketersediaan' => $terisi > 0 ? round($t['ready'] / $terisi * 100, 1) : null,
            'ketepatan' => $t['jam_tercatat'] > 0
                ? round(($t['jam_tercatat'] - $t['terlambat']) / $t['jam_tercatat'] * 100, 1)
                : null,
        ];
    }
}
