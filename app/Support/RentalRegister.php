<?php

namespace App\Support;

use App\Models\RentalReportRegister;
use App\Models\Vendor;
use Illuminate\Database\QueryException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Nomor register laporan tagihan rental: RTL/{KODE}/{BULAN-ROMAWI}/{TAHUN}/{URUT}.
 * Satu nomor per vendor per bulan; terbit saat laporan pertama kali diunduh
 * dan tetap sama bila diunduh ulang. Urut berjalan per tahun periode.
 */
final class RentalRegister
{
    public const PREFIX = 'RTL';

    private const ROMAWI = [1 => 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

    public static function format(string $kode, string $periode, int $urut): string
    {
        [$tahun, $bulan] = explode('-', $periode);

        return sprintf('%s/%s/%s/%s/%03d', self::PREFIX, $kode, self::ROMAWI[(int) $bulan], $tahun, $urut);
    }

    /** Ambil nomor yang sudah ada, atau terbitkan nomor baru. */
    public static function issue(Vendor $vendor, string $periode, ?int $userId): RentalReportRegister
    {
        for ($attempt = 0; $attempt < 3; $attempt++) {
            try {
                return DB::transaction(function () use ($vendor, $periode, $userId) {
                    $existing = RentalReportRegister::where('vendor_id', $vendor->id)
                        ->where('periode', $periode)
                        ->lockForUpdate()
                        ->first();

                    if ($existing) {
                        return $existing;
                    }

                    $tahun = (int) substr($periode, 0, 4);
                    $urut = (int) RentalReportRegister::where('tahun', $tahun)->lockForUpdate()->max('urut') + 1;

                    return RentalReportRegister::create([
                        'vendor_id' => $vendor->id,
                        'periode' => $periode,
                        'tahun' => $tahun,
                        'urut' => $urut,
                        'nomor' => self::format($vendor->kodeRegister(), $periode, $urut),
                        'created_by' => $userId,
                    ]);
                });
            } catch (QueryException $e) {
                // Bentrok unik karena dua unduhan bersamaan → ulangi
                if ($attempt === 2) {
                    throw $e;
                }
            }
        }

        throw new \LogicException('unreachable');
    }

    /**
     * Nomor yang sudah terbit untuk satu bulan, per vendor_id.
     *
     * @return Collection<int, string>
     */
    public static function forPeriode(string $periode): Collection
    {
        return RentalReportRegister::where('periode', $periode)->pluck('nomor', 'vendor_id');
    }
}
