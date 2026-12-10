<?php

namespace App\Support;

use App\Models\RentalContract;
use App\Models\RentalShiftLog;
use App\Models\Unit;
use App\Models\Vendor;
use App\Models\VendorInvoice;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Rekap tagihan unit rental per bulan kalender.
 *
 * Tarif per shift = tarif bulanan (periode kontrak yang berlaku di tanggal itu)
 * ÷ (jumlah hari bulan × 2). Shift Ready ditagih; BD & Tidak datang menjadi
 * potongan; shift yang belum diisi tidak ditagih dan ditandai. Pembulatan
 * rupiah hanya pada total vendor & total keseluruhan.
 */
final class RentalInvoice
{
    /**
     * @param  string  $bulan  YYYY-MM
     * @return array{bulan: string, hari: int, shift_per_bulan: int, vendors: list<array>, total: array}
     */
    public static function forMonth(string $bulan, ?int $vendorId = null): array
    {
        $start = Carbon::createFromFormat('Y-m-d', "{$bulan}-01")->startOfDay();
        $end = $start->copy()->endOfMonth()->startOfDay();
        $hari = $start->daysInMonth;
        $shiftPerBulan = $hari * 2;

        $contracts = RentalContract::query()
            ->overlapping($start->toDateString(), $end->toDateString())
            ->whereHas('unit', fn ($q) => $q->rental()->when($vendorId, fn ($u) => $u->where('vendor_id', $vendorId)))
            ->orderBy('mulai')
            ->get()
            ->groupBy('unit_id');

        $units = Unit::withTrashed()
            ->whereIn('id', $contracts->keys())
            ->with('vendor:id,nama,pic,no_hp')
            ->orderBy('no_unit')
            ->get();

        $logs = RentalShiftLog::query()
            ->whereIn('unit_id', $contracts->keys())
            ->whereBetween('tanggal', [$start->toDateString(), $end->toDateString()])
            ->get()
            ->groupBy('unit_id')
            ->map(fn (Collection $l) => $l->keyBy(fn (RentalShiftLog $x) => $x->tanggal->toDateString().'|'.$x->shift));

        $rows = $units->map(fn (Unit $unit) => self::unitRow(
            $unit,
            $contracts->get($unit->id),
            $logs->get($unit->id, collect()),
            $start,
            $end,
            $shiftPerBulan,
        ));

        $invoices = VendorInvoice::where('periode', $bulan)->get()->keyBy('vendor_id');
        $registers = RentalRegister::forPeriode($bulan);

        $vendors = $rows->groupBy(fn ($r) => $r['vendor']['id'] ?? 0)
            ->map(function (Collection $vendorRows) use ($invoices, $registers) {
                $vendor = $vendorRows->first()['vendor'];
                $sum = self::sum($vendorRows);
                $invoice = $invoices->get($vendor['id'] ?? 0);
                $nominal = $invoice ? (float) $invoice->nominal : null;

                return [
                    'vendor' => $vendor,
                    'register' => $registers->get($vendor['id'] ?? 0),
                    'units' => $vendorRows->values()->all(),
                    'total' => $sum,
                    'invoice' => $invoice ? [
                        'no_invoice' => $invoice->no_invoice,
                        'nominal' => $nominal,
                        'catatan' => $invoice->catatan,
                        'selisih' => round($nominal - $sum['tagihan'], 2),
                    ] : null,
                ];
            })
            ->sortBy(fn ($v) => $v['vendor']['nama'] ?? '')
            ->values();

        return [
            'bulan' => $bulan,
            'hari' => $hari,
            'shift_per_bulan' => $shiftPerBulan,
            'vendors' => $vendors->all(),
            'total' => self::sum($rows),
        ];
    }

    private static function unitRow(Unit $unit, Collection $contracts, Collection $logs, Carbon $start, Carbon $end, int $shiftPerBulan): array
    {
        $c = [
            'shift_kontrak' => 0, 'ready' => 0, 'bd' => 0, 'tidak_datang' => 0, 'belum_diisi' => 0,
            'pengganti' => 0, 'terlambat' => 0, 'jam_tercatat' => 0, 'nilai_kontrak' => 0.0, 'potongan' => 0.0,
            'belum_diisi_nilai' => 0.0, 'tagihan' => 0.0,
        ];
        $tarif = [];

        for ($d = $start->copy(); $d->lessThanOrEqualTo($end); $d->addDay()) {
            $day = $d->toDateString();
            $contract = $contracts->first(fn (RentalContract $k) => $k->mulai->toDateString() <= $day
                && ($k->selesai === null || $k->selesai->toDateString() >= $day));

            if (! $contract) {
                continue;
            }

            $perShift = (float) $contract->tarif_bulanan / $shiftPerBulan;
            $tarif[(string) $contract->tarif_bulanan] = (float) $contract->tarif_bulanan;

            foreach (RentalShift::SHIFTS as $shift) {
                $c['shift_kontrak']++;
                $c['nilai_kontrak'] += $perShift;
                $log = $logs->get("{$day}|{$shift}");

                if (! $log) {
                    $c['belum_diisi']++;
                    $c['belum_diisi_nilai'] += $perShift;

                    continue;
                }

                $c[$log->status]++;

                if ($log->status === RentalShift::READY) {
                    $c['tagihan'] += $perShift;
                    $c['pengganti'] += filled($log->unit_pengganti) ? 1 : 0;
                } else {
                    $c['potongan'] += $perShift;
                }

                $c['terlambat'] += $log->terlambat ? 1 : 0;
                $c['jam_tercatat'] += $log->jam_datang ? 1 : 0;
            }
        }

        foreach (['nilai_kontrak', 'potongan', 'belum_diisi_nilai', 'tagihan'] as $k) {
            $c[$k] = round($c[$k], 2);
        }

        return [
            'unit' => [
                'id' => $unit->id,
                'no_unit' => $unit->no_unit,
                'jenis_unit' => $unit->jenis_unit,
                'no_lambung' => $unit->no_lambung,
            ],
            'vendor' => $unit->vendor?->only(['id', 'nama', 'pic', 'no_hp']),
            'no_kontrak' => $contracts->pluck('no_kontrak')->filter()->unique()->values()->all(),
            'tarif_bulanan' => array_values($tarif),
        ] + $c;
    }

    /** Jumlah baris; nilai rupiah dibulatkan di total. */
    private static function sum(Collection $rows): array
    {
        $out = [];

        foreach (['shift_kontrak', 'ready', 'bd', 'tidak_datang', 'belum_diisi', 'pengganti', 'terlambat', 'jam_tercatat'] as $k) {
            $out[$k] = (int) $rows->sum($k);
        }

        foreach (['nilai_kontrak', 'potongan', 'belum_diisi_nilai', 'tagihan'] as $k) {
            $out[$k] = round((float) $rows->sum($k), 0);
        }

        $out['unit'] = $rows->count();

        return $out;
    }

    /** Vendor yang bisa dipilih di filter rekap. */
    public static function vendorOptions(): Collection
    {
        return Vendor::orderBy('nama')->get(['id', 'nama']);
    }
}
