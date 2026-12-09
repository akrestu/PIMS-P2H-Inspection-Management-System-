<?php

namespace App\Support;

use App\Models\P2hUserEntry;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

/**
 * Status kebersihan unit dari isian "tanggal terakhir dicuci" di form P2H.
 * Semua entry dihitung (termasuk yang menunggu approval): tanggal cuci adalah
 * fakta lapangan, tidak bergantung pada keputusan kelayakan unit.
 */
class UnitWashStatus
{
    /** Mulai kuning: 1 minggu belum dicuci */
    public const KUNING_HARI = 7;

    /** Mulai merah: 2 minggu atau lebih belum dicuci */
    public const MERAH_HARI = 14;

    /**
     * Tanggal cuci terakhir per unit sampai tanggal tertentu.
     *
     * @param  iterable<int>  $unitIds
     * @return Collection<int, string> unit_id => Y-m-d (unit tanpa data tidak ada di koleksi)
     */
    public static function lastWashed(iterable $unitIds, CarbonInterface $asOf): Collection
    {
        return P2hUserEntry::query()
            ->join('p2h_sessions', 'p2h_sessions.id', '=', 'p2h_user_entries.p2h_session_id')
            ->whereIn('p2h_sessions.unit_id', collect($unitIds)->all())
            ->whereNotNull('p2h_user_entries.tanggal_cuci')
            ->whereDate('p2h_user_entries.tanggal_cuci', '<=', $asOf->toDateString())
            ->groupBy('p2h_sessions.unit_id')
            ->selectRaw('p2h_sessions.unit_id as unit_id, MAX(p2h_user_entries.tanggal_cuci) as terakhir')
            ->pluck('terakhir', 'unit_id')
            ->map(fn ($d) => substr((string) $d, 0, 10));
    }

    /** 'hijau' | 'kuning' | 'merah' | null (belum ada data) */
    public static function level(?int $hari): ?string
    {
        return match (true) {
            $hari === null => null,
            $hari >= self::MERAH_HARI => 'merah',
            $hari >= self::KUNING_HARI => 'kuning',
            default => 'hijau',
        };
    }
}
