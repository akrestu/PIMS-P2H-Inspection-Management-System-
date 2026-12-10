<?php

namespace App\Support;

use App\Models\RentalContract;
use App\Models\RentalShiftLog;
use App\Models\Vendor;
use Illuminate\Support\Carbon;

/**
 * Laporan tagihan rental untuk finance: rekap (RentalInvoice) + timesheet
 * harian per shift + rincian kejadian (dasar potongan) + penanda tangan.
 */
final class RentalReport
{
    /**
     * @param  array{ttd1_nama?: ?string, ttd1_jabatan?: ?string, ttd2_nama?: ?string, ttd2_jabatan?: ?string}  $signers
     */
    public static function build(string $bulan, ?int $vendorId, array $signers, ?int $issuedBy = null, bool $issue = true): array
    {
        $rekap = RentalInvoice::forMonth($bulan, $vendorId);

        // Terbitkan nomor register per vendor saat laporan diunduh (tetap bila diunduh ulang)
        if ($issue) {
            $vendorModels = Vendor::whereIn('id', collect($rekap['vendors'])->pluck('vendor.id')->filter())->get()->keyBy('id');

            foreach ($rekap['vendors'] as $i => $group) {
                $vendor = $vendorModels->get($group['vendor']['id'] ?? 0);

                if ($vendor) {
                    $rekap['vendors'][$i]['register'] = RentalRegister::issue($vendor, $bulan, $issuedBy)->nomor;
                }
            }
        }

        $start = Carbon::createFromFormat('Y-m-d', "{$bulan}-01")->startOfDay();
        $end = $start->copy()->endOfMonth()->startOfDay();
        $unitIds = collect($rekap['vendors'])->flatMap(fn ($v) => collect($v['units'])->pluck('unit.id'))->all();

        $contracts = RentalContract::whereIn('unit_id', $unitIds)
            ->overlapping($start->toDateString(), $end->toDateString())
            ->get()
            ->groupBy('unit_id');

        $logs = RentalShiftLog::whereIn('unit_id', $unitIds)
            ->whereBetween('tanggal', [$start->toDateString(), $end->toDateString()])
            ->orderBy('tanggal')
            ->get();
        $logIndex = $logs->groupBy('unit_id')
            ->map(fn ($l) => $l->keyBy(fn (RentalShiftLog $x) => $x->tanggal->toDateString().'|'.$x->shift));

        $days = [];

        for ($d = $start->copy(); $d->lessThanOrEqualTo($end); $d->addDay()) {
            $days[] = $d->toDateString();
        }

        $timesheet = [];
        $events = [];

        foreach ($rekap['vendors'] as $group) {
            foreach ($group['units'] as $row) {
                $unitId = $row['unit']['id'];
                $isBus = $row['unit']['jenis_unit'] === 'Bus';
                $unitContracts = $contracts->get($unitId, collect());
                $cells = [];

                foreach (RentalShift::SHIFTS as $shift) {
                    foreach ($days as $day) {
                        $inContract = $unitContracts->contains(fn (RentalContract $k) => $k->mulai->toDateString() <= $day
                            && ($k->selesai === null || $k->selesai->toDateString() >= $day));
                        $log = $logIndex->get($unitId)?->get("{$day}|{$shift}");

                        $cells[$shift][$day] = self::cell($inContract, $log, $isBus);

                        if ($log && ($log->status !== RentalShift::READY || $log->terlambat || filled($log->unit_pengganti))) {
                            $events[] = [
                                'tanggal' => $day,
                                'shift' => $shift,
                                'vendor' => $group['vendor']['nama'] ?? '-',
                                'no_unit' => $row['unit']['no_unit'],
                                'kejadian' => self::eventLabel($log),
                                'jam_datang' => $log->jam_datang ? substr($log->jam_datang, 0, 5) : null,
                                'unit_pengganti' => $log->unit_pengganti,
                                'keterangan' => $log->keterangan,
                                'dipotong' => $log->status !== RentalShift::READY,
                            ];
                        }
                    }
                }

                $timesheet[] = [
                    'vendor' => $group['vendor']['nama'] ?? '-',
                    'unit' => $row['unit'],
                    'cells' => $cells,
                ];
            }
        }

        usort($events, fn ($a, $b) => [$a['tanggal'], $a['shift'], $a['no_unit']] <=> [$b['tanggal'], $b['shift'], $b['no_unit']]);

        return [
            'rekap' => $rekap,
            'label' => Carbon::createFromFormat('Y-m-d', "{$bulan}-01")->locale('id')->translatedFormat('F Y'),
            'vendor_filter' => $vendorId ? ($rekap['vendors'][0]['vendor']['nama'] ?? null) : null,
            'days' => $days,
            'timesheet' => $timesheet,
            'events' => $events,
            'batas' => RentalShift::BATAS_DATANG,
            'signers' => [
                ['nama' => $signers['ttd1_nama'] ?? null, 'jabatan' => $signers['ttd1_jabatan'] ?? 'Admin PIMS', 'peran' => 'Dibuat oleh'],
                ['nama' => $signers['ttd2_nama'] ?? null, 'jabatan' => $signers['ttd2_jabatan'] ?? 'HRGA Officer', 'peran' => 'Diperiksa oleh'],
            ],
            'dicetak' => now()->format('d/m/Y H:i'),
        ];
    }

    /**
     * Isi sel timesheet: kode status, jam datang bus, dan penanda.
     *
     * @return array{kode: string, jam: ?string, terlambat: bool, pengganti: bool}
     */
    private static function cell(bool $inContract, ?RentalShiftLog $log, bool $isBus): array
    {
        if (! $inContract && ! $log) {
            return ['kode' => '', 'jam' => null, 'terlambat' => false, 'pengganti' => false];
        }

        if (! $log) {
            return ['kode' => '?', 'jam' => null, 'terlambat' => false, 'pengganti' => false];
        }

        $kode = match ($log->status) {
            RentalShift::READY => 'R',
            RentalShift::BD => 'BD',
            default => 'TD',
        };

        return [
            'kode' => $kode,
            'jam' => $isBus && $log->jam_datang ? substr($log->jam_datang, 0, 5) : null,
            'terlambat' => $log->terlambat,
            'pengganti' => filled($log->unit_pengganti),
        ];
    }

    private static function eventLabel(RentalShiftLog $log): string
    {
        $parts = [match ($log->status) {
            RentalShift::BD => 'Breakdown',
            RentalShift::TIDAK_DATANG => 'Tidak datang',
            default => 'Ready',
        }];

        if ($log->terlambat) {
            $parts[] = 'terlambat';
        }

        if (filled($log->unit_pengganti)) {
            $parts[] = 'unit pengganti';
        }

        return implode(', ', $parts);
    }
}
