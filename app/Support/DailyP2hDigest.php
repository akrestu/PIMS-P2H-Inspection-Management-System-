<?php

namespace App\Support;

use App\Models\P2hFinding;
use App\Models\P2hSession;
use App\Models\P2hUserEntry;
use App\Models\Site;
use App\Models\Unit;
use App\Models\UnitDowntimeLog;
use Carbon\Carbon;
use Carbon\CarbonInterface;
use Carbon\CarbonPeriod;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * Menyusun data P2H pada rentang tanggal yang dipilih, terstruktur dan deterministik.
 * Hanya P2H (dan temuannya) yang masuk dalam rentang tersebut yang ditampilkan.
 * Data ini sumber tunggal untuk template WhatsApp maupun narasi AI,
 * sehingga angka dan nama unit tidak pernah dikarang oleh AI.
 */
class DailyP2hDigest
{
    /** Batas riwayat untuk menghitung lama unit belum P2H */
    private const MISSING_LOOKBACK_DAYS = 30;

    /** Jumlah item penyebab BD yang ditulis sebelum diringkas "+N item lain" */
    private const BD_CAUSE_LIMIT = 3;

    public static function build(CarbonInterface $start, ?CarbonInterface $end = null, ?int $siteId = null, ?string $jenisUnit = null): array
    {
        $end ??= $start;

        // Pastikan tidak ada item Tidak Layak yang terlewat menjadi temuan
        P2hFinding::syncMissing($start);

        $unitScope = fn (Builder $q) => $q
            ->when($siteId, fn ($q) => $q->where('site_id', $siteId))
            ->when($jenisUnit, fn ($q) => $q->where('jenis_unit', $jenisUnit));

        // Entry yang ditolak approver tidak dianggap sebagai hasil P2H
        $notRejected = fn ($q) => $q->where(fn ($q) => $q->whereNull('approval_status')->orWhere('approval_status', '!=', 'rejected'));

        $sessions = P2hSession::query()
            ->whereDate('tanggal', '>=', $start)
            ->whereDate('tanggal', '<=', $end)
            ->whereHas('unit', $unitScope)
            ->whereHas('userEntries', $notRejected)
            ->with([
                'unit',
                'userEntries' => fn ($q) => $notRejected($q)->orderBy('user_slot'),
                'userEntries.user:id,name',
                'userEntries.answers:id,p2h_user_entry_id,p2h_finding_id,kondisi,item_nama,item_kode_bahaya',
                'userEntries.answers.finding.pic:id,name',
            ])
            ->get()
            ->sortBy(fn (P2hSession $s) => [$s->tanggal->toDateString(), $s->unit?->no_unit])
            ->values();

        $recurrence = P2hFinding::recurrenceCounts($end);

        // Downtime yang overlap rentang laporan: dipakai untuk "BD sejak kapan"
        $activeUnits = Unit::active()->where($unitScope)->orderBy('no_unit')->get(['id', 'no_unit']);
        $downtimes = UnitDowntimeLog::whereIn('unit_id', $activeUnits->pluck('id'))
            ->inRange($start->toDateString(), $end->toDateString())
            ->get(['unit_id', 'tipe', 'jam_mulai', 'jam_selesai', 'keterangan', 'opened_by_entry_id', 'progress', 'progress_status', 'progress_updated_at'])
            ->groupBy('unit_id');

        // Penyebab BD otomatis: item Tidak Layak + alasan pada P2H yang membuka downtime
        $bdCauses = P2hUserEntry::whereIn('id', $downtimes->flatten()->pluck('opened_by_entry_id')->filter()->unique())
            ->with(['answers' => fn ($q) => $q->where('kondisi', 'Tidak Layak')->select('id', 'p2h_user_entry_id', 'item_nama', 'item_kode_bahaya')])
            ->get(['id', 'justifikasi_kondisi'])
            ->keyBy('id');

        $units = $sessions->map(function (P2hSession $session) use ($recurrence, $end, $downtimes) {
            $entries = $session->userEntries;
            // Temuan diambil dari item "Tidak Layak" pada P2H hari itu — termasuk temuan
            // gabungan yang pertama kali tercatat di hari sebelumnya dan masih dilaporkan.
            // Item sama dari beberapa shift di hari yang sama cukup tampil sekali.
            $findings = $entries
                ->flatMap(fn (P2hUserEntry $e) => $e->answers->where('kondisi', 'Tidak Layak'))
                ->map(fn ($answer) => $answer->finding)
                ->filter()
                ->unique('id')
                ->reverse()
                ->unique(fn (P2hFinding $f) => mb_strtolower(trim((string) $f->item_nama)))
                ->reverse()
                ->values();
            // Keputusan final unit = keputusan pada pengisian P2H terakhir hari itu
            $latest = $entries->last();
            $isBd = $latest?->kondisi_akhir === 'BD';
            $recommended = $latest?->recommendedKondisi();
            $downtime = $isBd ? self::downtimeOn($downtimes->get($session->unit_id, collect()), $session->tanggal) : null;

            return [
                'tanggal' => $session->tanggal->toDateString(),
                'no_unit' => $session->unit?->no_unit,
                'jenis_unit' => $session->unit?->jenis_unit,
                'no_lambung' => $session->unit?->no_lambung,
                'kondisi' => $isBd ? 'tidak_layak' : ($findings->isNotEmpty() ? 'temuan' : 'layak'),
                'kondisi_akhir' => $latest?->kondisi_akhir,
                'bd_sejak' => $downtime?->jam_mulai->toDateTimeString(),
                'bd_hari' => $downtime ? self::daysSince($downtime, $session->tanggal) : null,
                'bd_progress' => filled($downtime?->progress) ? trim($downtime->progress) : null,
                'bd_progress_status' => $downtime ? ($downtime->progress_status?->value ?? 'belum') : null,
                'bd_progress_updated_at' => $downtime?->progress_updated_at?->toDateTimeString(),
                'keputusan' => [
                    'final' => $latest?->kondisi_akhir,
                    'rekomendasi_sistem' => $recommended,
                    'berbeda_dari_rekomendasi' => $recommended !== null && $latest?->kondisi_akhir !== $recommended,
                    'alasan' => filled($latest?->justifikasi_kondisi) ? trim($latest->justifikasi_kondisi) : null,
                    'oleh' => $latest?->user?->name,
                ],
                'entries' => $entries->map(fn (P2hUserEntry $e) => [
                    'driver' => $e->user?->name,
                    'shift' => $e->shift,
                    'kondisi_akhir' => $e->kondisi_akhir,
                    'approval_status' => $e->approval_status,
                    'catatan' => $e->justifikasi_kondisi,
                ])->all(),
                'findings' => $findings->map(fn (P2hFinding $f) => self::mapFinding($f, $recurrence, $end))->values()->all(),
            ];
        });

        // Unit aktif yang tidak melakukan P2H, per tanggal. Unit yang hari itu sedang
        // BD/PM/Servis (status dari admin atau P2H sebelumnya) dipisahkan sebagai "tidak Ready"
        // karena memang tidak wajib P2H.
        $filled = $units->groupBy('tanggal')->map(fn ($g) => $g->pluck('no_unit')->all());

        // Riwayat tanggal P2H sah per unit untuk menghitung "sudah berapa hari belum P2H"
        $lookback = self::MISSING_LOOKBACK_DAYS;
        $p2hDates = P2hSession::query()
            ->whereIn('unit_id', $activeUnits->pluck('id'))
            ->whereDate('tanggal', '>=', $start->copy()->subDays($lookback))
            ->whereDate('tanggal', '<=', $end)
            ->whereHas('userEntries', $notRejected)
            ->get(['unit_id', 'tanggal'])
            ->groupBy('unit_id')
            ->map(fn ($g) => $g->map(fn ($s) => $s->tanggal->toDateString())->unique()->sort()->values());

        $belumP2h = [];
        $belumHari = [];
        $tidakReady = [];
        foreach (CarbonPeriod::create($start, $end) as $day) {
            $date = $day->toDateString();
            $belumP2h[$date] = [];
            $belumHari[$date] = [];
            $tidakReady[$date] = [];

            foreach ($activeUnits as $unit) {
                if (in_array($unit->no_unit, $filled->get($date, []), true)) {
                    continue;
                }

                $log = self::downtimeOn($downtimes->get($unit->id, collect()), $day);

                if ($log) {
                    $tidakReady[$date][] = [
                        'no_unit' => $unit->no_unit,
                        'status' => $log->tipe,
                        'sejak' => $log->jam_mulai->toDateTimeString(),
                        'hari' => self::daysSince($log, $day),
                        'keterangan' => self::downtimeNote($log, $bdCauses),
                        'progress' => filled($log->progress) ? trim($log->progress) : null,
                        'progress_status' => $log->progress_status?->value ?? 'belum',
                        'progress_updated_at' => $log->progress_updated_at?->toDateTimeString(),
                    ];
                } else {
                    $belumP2h[$date][] = $unit->no_unit;
                    // Hari berturut-turut tanpa P2H sampai tanggal ini (null = lebih dari batas riwayat)
                    $last = $p2hDates->get($unit->id, collect())->filter(fn ($d) => $d < $date)->last();
                    $belumHari[$date][$unit->no_unit] = $last ? (int) Carbon::parse($last)->diffInDays($day->copy()->startOfDay(), absolute: true) : null;
                }
            }
        }

        $availability = FleetAvailability::build($start, $end, ['site_id' => $siteId, 'jenis_unit' => $jenisUnit])['summary'];

        // Kebersihan unit per tanggal akhir laporan: hari sejak terakhir dicuci (null = belum ada data)
        $washed = UnitWashStatus::lastWashed($activeUnits->pluck('id'), $end);
        $cuci = $activeUnits->map(function (Unit $unit) use ($washed, $end) {
            $tanggal = $washed->get($unit->id);
            $hari = $tanggal ? (int) Carbon::parse($tanggal)->startOfDay()->diffInDays($end->copy()->startOfDay()) : null;

            return [
                'no_unit' => $unit->no_unit,
                'tanggal' => $tanggal,
                'hari' => $hari,
                'level' => UnitWashStatus::level($hari),
            ];
        })->sort(fn ($a, $b) => (($b['hari'] ?? -1) <=> ($a['hari'] ?? -1)) ?: strnatcasecmp($a['no_unit'], $b['no_unit']))
            ->values()->all();

        $label = fn (CarbonInterface $d) => $d->copy()->locale('id')->translatedFormat('l, d F Y');
        $allFindings = $units->flatMap(fn ($u) => $u['findings']);

        return [
            'tanggal_mulai' => $start->toDateString(),
            'tanggal_selesai' => $end->toDateString(),
            'tanggal_label' => $start->isSameDay($end)
                ? $label($start)
                : $start->copy()->locale('id')->translatedFormat('d M Y').' – '.$end->copy()->locale('id')->translatedFormat('d M Y'),
            'multi_hari' => ! $start->isSameDay($end),
            'site' => $siteId ? Site::find($siteId)?->name : null,
            'site_id' => $siteId,
            'jenis_unit' => $jenisUnit,
            'stats' => [
                'sudah_p2h' => $units->count(),
                'unit_temuan' => $units->where('kondisi', 'temuan')->count(),
                'unit_tidak_layak' => $units->where('kondisi', 'tidak_layak')->count(),
                'temuan' => $allFindings->count(),
                'temuan_belum_selesai' => $allFindings->where('status', '!=', 'closed')->count(),
                'temuan_overdue' => $allFindings->where('overdue', true)->count(),
                'total_unit' => $activeUnits->count(),
                'belum_p2h' => collect($belumP2h)->sum(fn ($list) => count($list)),
                'tidak_ready' => collect($tidakReady)->sum(fn ($list) => count($list)),
            ],
            'units' => $units->all(),
            'belum_p2h' => $belumP2h,
            'belum_p2h_hari' => $belumHari,
            'tidak_ready' => $tidakReady,
            'pa' => $availability['pa_by_jenis'],
            'cuci' => $cuci,
            'cuci_batas' => ['kuning' => UnitWashStatus::KUNING_HARI, 'merah' => UnitWashStatus::MERAH_HARI],
        ];
    }

    /** Downtime (BD/PM/Servis) yang sedang berjalan pada tanggal tersebut. */
    private static function downtimeOn(Collection $logs, CarbonInterface $day): ?UnitDowntimeLog
    {
        $dayStart = $day->copy()->startOfDay();
        $dayEnd = $day->copy()->endOfDay()->min(now());

        return $logs->sortByDesc('jam_mulai')->first(fn (UnitDowntimeLog $l) => $l->jam_mulai->lessThanOrEqualTo($dayEnd)
            && ($l->jam_selesai === null || $l->jam_selesai->greaterThan($dayStart)));
    }

    /**
     * Keterangan downtime untuk laporan. Downtime yang dibuka otomatis oleh P2H
     * diganti penyebabnya (item Tidak Layak + alasan), bukan teks "Otomatis dari P2H".
     */
    private static function downtimeNote(UnitDowntimeLog $log, Collection $bdCauses): ?string
    {
        $entry = $log->opened_by_entry_id ? $bdCauses->get($log->opened_by_entry_id) : null;
        if ($entry === null) {
            return filled($log->keterangan) ? trim($log->keterangan) : null;
        }

        // Item AA (kritis) lebih dulu; daftar panjang diringkas agar laporan tetap pendek
        $all = $entry->answers
            ->sortBy(fn ($a) => $a->item_kode_bahaya === 'AA' ? 0 : 1)
            ->map(fn ($a) => trim((string) $a->item_nama).($a->item_kode_bahaya === 'AA' ? ' (AA)' : ''))
            ->filter()
            ->unique()
            ->values();
        $items = $all->take(self::BD_CAUSE_LIMIT)->implode(', ')
            .($all->count() > self::BD_CAUSE_LIMIT ? ' +'.($all->count() - self::BD_CAUSE_LIMIT).' item lain' : '');

        return collect([
            $items !== '' ? "Temuan: {$items}" : null,
            filled($entry->justifikasi_kondisi) ? 'Alasan: '.trim($entry->justifikasi_kondisi) : null,
        ])->filter()->implode(' · ') ?: null;
    }

    /** Lama downtime dalam hari kalender sampai tanggal laporan (0 = mulai hari itu). */
    private static function daysSince(UnitDowntimeLog $log, CarbonInterface $day): int
    {
        return (int) $log->jam_mulai->copy()->startOfDay()->diffInDays($day->copy()->startOfDay(), absolute: true);
    }

    private static function mapFinding(P2hFinding $finding, Collection $recurrence, CarbonInterface $asOf): array
    {
        return [
            'id' => $finding->id,
            'item' => $finding->item_nama,
            'kode_bahaya' => $finding->kode_bahaya,
            'keterangan' => $finding->keterangan,
            'tindakan' => $finding->tindakan_perbaikan,
            'pic' => $finding->pic?->name,
            'target' => $finding->target_selesai?->toDateString(),
            'status' => $finding->status->value,
            'overdue' => $finding->isOverdue(),
            'berulang' => $finding->recurringCount($recurrence),
        ];
    }
}
