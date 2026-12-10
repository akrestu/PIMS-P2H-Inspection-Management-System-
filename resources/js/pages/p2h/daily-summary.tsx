import { Head, Link, router, useHttp, usePage } from '@inertiajs/react';
import {
    ChevronLeft,
    ChevronRight,
    ClipboardCopy,
    ImageDown,
    Loader2,
    RotateCcw,
    Send,
    Sparkles,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { generateAi } from '@/actions/App/Http/Controllers/P2hDailySummaryController';
import InputError from '@/components/input-error';
import { KpiCard } from '@/components/pims/kpi';
import { PageHeader } from '@/components/pims/page-header';
import { Button } from '@/components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useClipboard } from '@/hooks/use-clipboard';
import { useWhatsAppShare } from '@/hooks/use-whatsapp-share';
import { formatDate, formatPercent } from '@/lib/format';
import {
    copyText,
    downloadBlob,
    drawSummaryImage,
    shareSummaryImage,
} from '@/lib/p2h-summary-image';
import type { DowntimeProgressStatus } from '@/lib/p2h-summary-image';
import { cn } from '@/lib/utils';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Finding {
    id: number;
    item: string | null;
    kode_bahaya: string | null;
    keterangan: string | null;
    tindakan: string | null;
    pic: string | null;
    target: string | null;
    status: 'open' | 'progress' | 'closed';
    overdue?: boolean;
    berulang?: number | null;
}

interface UnitSummary {
    tanggal: string;
    no_unit: string;
    jenis_unit: string;
    no_lambung: string | null;
    kondisi: 'layak' | 'temuan' | 'tidak_layak';
    kondisi_akhir: string | null;
    bd_hari?: number | null;
    bd_progress?: string | null;
    bd_progress_status?: DowntimeProgressStatus | null;
    bd_progress_updated_at?: string | null;
    entries: { driver: string | null; shift: string | null }[];
    findings: Finding[];
}

interface Digest {
    tanggal_label: string;
    multi_hari: boolean;
    site: string | null;
    stats: {
        sudah_p2h: number;
        unit_temuan: number;
        unit_tidak_layak: number;
        temuan: number;
        temuan_belum_selesai: number;
        temuan_overdue: number;
        total_unit: number;
        belum_p2h: number;
        tidak_ready: number;
    };
    units: UnitSummary[];
    jenis_unit?: string | null;
    belum_p2h?: Record<string, string[]>;
    belum_p2h_hari?: Record<string, Record<string, number | null>>;
    tidak_ready?: Record<
        string,
        {
            no_unit: string;
            status: string;
            hari?: number | null;
            keterangan?: string | null;
            progress?: string | null;
            progress_status?: DowntimeProgressStatus | null;
            progress_updated_at?: string | null;
        }[]
    >;
    pa?: Record<string, { pa: number | null; total: number; bd: number }>;
    /** Kebersihan unit per tanggal akhir laporan, urut dari paling lama belum dicuci */
    cuci?: UnitCuci[];
    cuci_batas?: { kuning: number; merah: number };
}

interface UnitCuci {
    no_unit: string;
    tanggal: string | null;
    /** Hari sejak terakhir dicuci; null = belum ada data */
    hari: number | null;
    level: 'hijau' | 'kuning' | 'merah' | null;
}

const CUCI_TONE = {
    hijau: 'bg-success-soft text-success',
    kuning: 'bg-warning-soft text-warning',
    merah: 'bg-danger-soft text-danger',
    none: 'bg-muted text-muted-foreground',
} as const;

interface Filters {
    start: string;
    end: string;
    site_id: number | null;
    jenis_unit: string | null;
}

interface Props {
    digest: Digest;
    template: string;
    filters: Filters;
    jenisOptions: string[];
    sites: { id: number; name: string }[];
    aiEnabled: boolean;
}

interface AiResponse {
    text: string;
    fallback: boolean;
    message?: string;
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function DailySummary({
    digest,
    template,
    filters,
    jenisOptions,
    sites,
    aiEnabled,
}: Props) {
    const [text, setText] = useState(template);
    const [source, setSource] = useState<'template' | 'ai'>('template');
    const [, copy] = useClipboard();
    const { share } = useWhatsAppShare();
    const http = useHttp<Filters, AiResponse>({ ...filters });
    const { errors } = usePage<{ errors: Record<string, string> }>().props;
    const today = new Date().toLocaleDateString('en-CA');

    // preserveState: false → halaman di-mount ulang, teks kembali ke template terbaru
    const applyFilter = (next: Partial<Filters>) => {
        router.get(
            '/p2h/daily-summary',
            { ...filters, ...next },
            { preserveState: false, preserveScroll: true },
        );
    };

    const handleAi = async () => {
        try {
            const res = await http.submit(generateAi());
            setText(res.text);
            setSource(res.fallback ? 'template' : 'ai');

            if (res.fallback) {
                toast.warning('Ringkasan AI tidak tersedia', {
                    description: res.message,
                });
            } else {
                toast.success('Ringkasan dirapikan oleh AI', {
                    description: 'Periksa kembali sebelum dikirim.',
                });
            }
        } catch {
            toast.error('Gagal menghubungi server', {
                description: 'Coba lagi beberapa saat.',
            });
        }
    };

    const handleCopy = async () => {
        if (await copy(text)) {
            toast.success('Teks disalin', {
                description: 'Tempelkan di grup WhatsApp.',
            });
        } else {
            toast.error('Gagal menyalin ke clipboard');
        }
    };

    // Navigasi hari ‹ › (RingkasanHarian-Desktop.png) — tidak bisa ke masa depan
    const day = filters.end;
    const shiftDay = (delta: number) => {
        const d = new Date(`${day}T00:00:00`);
        d.setDate(d.getDate() + delta);
        const iso = d.toLocaleDateString('en-CA');

        applyFilter({ start: iso, end: iso });
    };

    const s = digest.stats;
    const wajib = Math.max(0, s.total_unit - s.tidak_ready);
    const pct = wajib > 0 ? (s.sudah_p2h / wajib) * 100 : null;
    const paRows = Object.values(digest.pa ?? {});
    const paTotal = paRows.reduce((n, r) => n + r.total, 0);
    const pa =
        paTotal > 0
            ? paRows.reduce((n, r) => n + (r.pa ?? 0) * r.total, 0) / paTotal
            : null;
    const belum = digest.belum_p2h?.[day] ?? [];
    const tidakReady = digest.tidak_ready?.[day] ?? [];
    const bdUnits = digest.units.filter((u) => u.kondisi === 'tidak_layak');
    const cuci = digest.cuci ?? [];
    const cuciBatas = digest.cuci_batas ?? { kuning: 7, merah: 14 };
    const cuciCount = {
        hijau: cuci.filter((c) => c.level === 'hijau').length,
        kuning: cuci.filter((c) => c.level === 'kuning').length,
        merah: cuci.filter((c) => c.level === 'merah').length,
        none: cuci.filter((c) => c.level === null).length,
    };

    // Gambar ringkasan untuk grup WA — data hari yang dipilih (hari terakhir bila rentang)
    // captionOnly: hanya salin caption ringkas tanpa membuat gambar
    const handleShareImage = async (captionOnly = false) => {
        const natural = (a: string, b: string) =>
            a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' });
        const dayUnits = digest.units.filter((u) => u.tanggal === day);
        const dayBd = dayUnits.filter((u) => u.kondisi === 'tidak_layak');
        const dayFindings = dayUnits.flatMap((u) => u.findings);
        // Progress perbaikan BD: hari sejak update terakhir, dihitung terhadap tanggal laporan
        const STALE_HARI = 2;
        const progressInfo = (
            status: DowntimeProgressStatus | null | undefined,
            text: string | null | undefined,
            updatedAt: string | null | undefined,
        ) => {
            const st = status ?? 'belum';
            const update_hari = updatedAt
                ? Math.max(
                      0,
                      Math.round(
                          (new Date(`${day}T00:00:00`).getTime() -
                              new Date(
                                  `${updatedAt.slice(0, 10)}T00:00:00`,
                              ).getTime()) /
                              86_400_000,
                      ),
                  )
                : null;

            return {
                progress_status: st,
                progress: text ?? null,
                update_hari,
                stale:
                    (st === 'dikerjakan' || st === 'menunggu_part') &&
                    (update_hari === null || update_hari > STALE_HARI),
            };
        };
        const belumHari = digest.belum_p2h_hari?.[day] ?? {};
        const jenis =
            digest.jenis_unit === 'Light Vehicle'
                ? 'LV'
                : (digest.jenis_unit ?? 'UNIT');
        const bdTotal = dayBd.length + tidakReady.length;
        const temuanCount = dayUnits.filter(
            (u) => u.kondisi !== 'tidak_layak' && u.findings.length > 0,
        ).length;

        const canvas = captionOnly
            ? null
            : await drawSummaryImage({
            title: digest.jenis_unit ?? 'Semua Jenis Unit',
            meta: [
                formatDate(new Date(`${day}T00:00:00`), { withDay: true }),
                digest.site ? `Site ${digest.site}` : null,
            ]
                .filter(Boolean)
                .join(' · '),
            caption: `${belum.length} unit belum P2H · ${bdTotal} unit BD · ${temuanCount} unit ada temuan`,
            pct,
            pa: Object.entries(digest.pa ?? {}).map(([label, r]) => ({
                label,
                pa: r.pa,
                total: r.total,
                bd: r.bd,
            })),
            temuan: {
                open: dayFindings.filter((x) => x.status === 'open').length,
                progress: dayFindings.filter((x) => x.status === 'progress')
                    .length,
                closed: dayFindings.filter((x) => x.status === 'closed').length,
                overdue: dayFindings.filter(
                    (x) => x.overdue && x.status !== 'closed',
                ).length,
            },
            cuci: cuci.map((c) => ({
                no_unit: c.no_unit,
                hari: c.hari,
                level: c.level,
            })),
            cuciBatas,
            kritis: dayUnits
                .flatMap((u) =>
                    u.findings
                        .filter((x) => x.kode_bahaya === 'AA')
                        .map((x) => ({
                            no_unit: u.no_unit,
                            item: x.item,
                            pic: x.pic,
                            status: x.status,
                        })),
                )
                .sort((a, b) => natural(a.no_unit, b.no_unit)),
            kpis: [
                {
                    label: 'P2H masuk',
                    icon: 'check',
                    progress: pct,
                    value: String(dayUnits.length),
                    unit: `/ ${wajib}`,
                    sub:
                        pct === null
                            ? 'Tidak ada unit wajib'
                            : `${formatPercent(pct)} unit wajib`,
                },
                {
                    label: 'Belum P2H',
                    icon: 'clock',
                    value: String(belum.length),
                    sub:
                        belum.length > 0
                            ? 'unit Ready belum diperiksa'
                            : 'Semua unit sudah P2H',
                    subTone: belum.length > 0 ? 'warning' : 'muted',
                },
                {
                    label: 'Ada temuan',
                    icon: 'alert',
                    value: String(temuanCount),
                    sub:
                        temuanCount > 0
                            ? 'unit perlu tindak lanjut'
                            : 'Tidak ada',
                    subTone: temuanCount > 0 ? 'warning' : 'muted',
                },
                {
                    label: 'Unit BD',
                    icon: 'x',
                    value: String(bdTotal),
                    tone: bdTotal > 0 ? 'danger' : 'default',
                    sub: pa !== null ? `PA ${formatPercent(pa)}` : 'Tidak ada',
                    subTone: 'muted',
                },
            ],
            sudah: dayUnits
                .filter((u) => u.kondisi !== 'tidak_layak')
                .map((u) => ({
                    no_unit: u.no_unit,
                    temuan: u.findings.some((f) => f.kode_bahaya === 'AA')
                        ? ('AA' as const)
                        : u.findings.length > 0
                          ? ('temuan' as const)
                          : null,
                }))
                .sort((a, b) => natural(a.no_unit, b.no_unit)),
            belum: [...belum].sort(natural).map((no) => ({
                no_unit: no,
                hari: no in belumHari ? belumHari[no] : 1,
            })),
            bd: [
                ...dayBd.map((u) => ({
                    no_unit: u.no_unit,
                    status: 'BD',
                    hari: u.bd_hari ?? 0,
                    penyebab:
                        u.findings
                            .map((f) => f.item)
                            .filter(Boolean)
                            .join(', ') || 'Hasil P2H: BD',
                    ...progressInfo(
                        u.bd_progress_status,
                        u.bd_progress,
                        u.bd_progress_updated_at,
                    ),
                })),
                ...tidakReady.map((t) => ({
                    no_unit: t.no_unit,
                    status: t.status,
                    hari: t.hari ?? null,
                    penyebab: t.keterangan ?? null,
                    ...progressInfo(
                        t.progress_status,
                        t.progress,
                        t.progress_updated_at,
                    ),
                })),
            ].sort(
                (a, b) =>
                    (b.hari ?? -1) - (a.hari ?? -1) ||
                    natural(a.no_unit, b.no_unit),
            ),
            footer: `Dibuat dari PIMS · ${new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}`,
        });

        // Caption ringkas WA yang menyertai gambar; detail lengkap ada di gambar
        const daftar = (units: string[], max = 8) =>
            units.length > max
                ? `${units.slice(0, max).join(', ')} +${units.length - max} lainnya`
                : units.join(', ');
        const belumLama = [...belum]
            .sort(natural)
            .filter((no) => {
                const h = no in belumHari ? belumHari[no] : 1;

                return h === null || h >= 2;
            })
            .map((no) => {
                const h = belumHari[no];

                return `${no} (${h === null ? '>30' : h} hari)`;
            });
        const aaUnits = [
            ...new Set(
                dayUnits
                    .filter((u) =>
                        u.findings.some((x) => x.kode_bahaya === 'AA'),
                    )
                    .map((u) => u.no_unit),
            ),
        ].sort(natural);
        const bdItems = [
            ...dayBd.map((u) => ({
                no_unit: u.no_unit,
                ...progressInfo(
                    u.bd_progress_status,
                    u.bd_progress,
                    u.bd_progress_updated_at,
                ),
            })),
            ...tidakReady.map((t) => ({
                no_unit: t.no_unit,
                ...progressInfo(
                    t.progress_status,
                    t.progress,
                    t.progress_updated_at,
                ),
            })),
        ].sort((a, b) => natural(a.no_unit, b.no_unit));
        const progressRekap = (
            [
                ['belum', 'belum dikerjakan'],
                ['dikerjakan', 'dikerjakan'],
                ['menunggu_part', 'menunggu part'],
                ['selesai', 'selesai perbaikan'],
            ] as const
        )
            .map(([k, label]) => ({
                n: bdItems.filter((p) => p.progress_status === k).length,
                label,
            }))
            .filter((x) => x.n > 0)
            .map((x) => `${x.n} ${x.label}`)
            .join(', ');
        const bdStale = bdItems.filter((p) => p.stale).map((p) => p.no_unit);
        // Kebersihan: digest sudah urut dari paling lama belum dicuci
        const cuciLabel = (c: UnitCuci) => `${c.no_unit} (${c.hari} hari)`;
        const cuciMerah = cuci
            .filter((c) => c.level === 'merah')
            .map(cuciLabel);
        const cuciKuning = cuci
            .filter((c) => c.level === 'kuning')
            .map(cuciLabel);

        // Bagian "Perlu perhatian" hanya berisi hal yang perlu ditindaklanjuti
        const perhatian = [
            belumLama.length
                ? `- Belum P2H 2 hari atau lebih: ${daftar(belumLama, 6)}`
                : null,
            aaUnits.length ? `- Temuan kritis (AA): ${daftar(aaUnits)}` : null,
            bdItems.length
                ? `- Unit BD / tidak ready: ${daftar(bdItems.map((b) => b.no_unit))}`
                : null,
            bdItems.length ? `- Progress perbaikan: ${progressRekap}` : null,
            bdStale.length
                ? `- Tanpa update progress lebih dari ${STALE_HARI} hari: ${daftar(bdStale)}`
                : null,
            cuciMerah.length
                ? `- Belum dicuci ${cuciBatas.merah} hari atau lebih: ${daftar(cuciMerah)}`
                : null,
            cuciKuning.length
                ? `- Belum dicuci ${cuciBatas.kuning}–${cuciBatas.merah - 1} hari: ${daftar(cuciKuning)}`
                : null,
        ].filter((l): l is string => l !== null);

        const caption = [
            `*LAPORAN HARIAN P2H ${jenis.toUpperCase()}*`,
            [
                formatDate(new Date(`${day}T00:00:00`), { withDay: true }),
                digest.site ? `Site ${digest.site}` : null,
            ]
                .filter(Boolean)
                .join(' | '),
            '',
            '*Ringkasan*',
            `- P2H masuk: ${dayUnits.length} dari ${wajib} unit${pct === null ? '' : ` (${formatPercent(pct)})`}`,
            `- Belum P2H: ${belum.length} unit`,
            `- Unit dengan temuan: ${temuanCount} unit`,
            `- BD / tidak ready: ${bdTotal} unit`,
            ...(pa !== null ? [`- PA: ${formatPercent(pa)}`] : []),
            '',
            '*Perlu perhatian*',
            ...(perhatian.length ? perhatian : ['- Tidak ada catatan khusus']),
            '',
            '_Rincian per unit terlampir pada gambar._',
        ].join('\n');

        if (!canvas) {
            if (await copyText(caption)) {
                toast.success('Caption ringkasan disalin', {
                    description: 'Tempelkan di grup WhatsApp.',
                });
            } else {
                toast.error('Gagal menyalin ke clipboard');
            }

            return;
        }

        try {
            const result = await shareSummaryImage(
                canvas,
                `ringkasan-p2h-${jenis.toLowerCase()}-${day}.png`,
                caption,
            );

            if (result.status === 'fallback') {
                downloadBlob(result.blob, result.filename);
                toast.success('Gambar diunduh', {
                    description:
                        'Lampirkan di WhatsApp; gunakan Salin summary untuk caption.',
                });
            }
        } catch {
            toast.error('Gagal membuat gambar');
        }
    };

    const actions: {
        tone: 'danger' | 'warning';
        label: React.ReactNode;
        href: string;
        cta: string;
    }[] = [
        ...bdUnits.map((u) => ({
            tone: 'danger' as const,
            label: (
                <>
                    <b className="font-semibold">{u.no_unit}</b> Tidak Layak ·{' '}
                    {u.findings
                        .map((f) => f.item)
                        .filter(Boolean)
                        .join(', ') || 'item kritis'}
                </>
            ),
            href: '/downtime',
            cta: 'Downtime',
        })),
        ...tidakReady
            .filter((t) => !bdUnits.some((u) => u.no_unit === t.no_unit))
            .map((t) => ({
                tone: 'warning' as const,
                label: (
                    <>
                        <b className="font-semibold">{t.no_unit}</b> tidak Ready
                        · {t.status}
                    </>
                ),
                href: '/downtime',
                cta: 'Downtime',
            })),
        ...(belum.length > 0
            ? [
                  {
                      tone: 'warning' as const,
                      label: (
                          <>
                              <b className="font-semibold">
                                  {belum.length} unit
                              </b>{' '}
                              belum P2H · {belum.join(', ')}
                          </>
                      ),
                      href: '/monitoring-p2h',
                      cta: 'Monitoring',
                  },
              ]
            : []),
        ...(s.temuan_overdue > 0
            ? [
                  {
                      tone: 'warning' as const,
                      label: (
                          <>
                              <b className="font-semibold">
                                  {s.temuan_overdue} temuan
                              </b>{' '}
                              lewat tenggat dari {s.temuan_belum_selesai} open
                          </>
                      ),
                      href: '/p2h/findings?status=overdue',
                      cta: 'Temuan',
                  },
              ]
            : []),
    ];

    const kpis = [
        {
            label: 'P2H masuk',
            value: `${s.sudah_p2h} / ${wajib}`,
            sub:
                pct === null
                    ? 'tidak ada unit wajib'
                    : `${formatPercent(pct)} unit wajib`,
            tone: 'default' as const,
        },
        {
            label: 'Layak / tidak layak',
            value: `${s.sudah_p2h - s.unit_tidak_layak} / ${s.unit_tidak_layak}`,
            sub: 'tidak layak otomatis BD',
            tone:
                s.unit_tidak_layak > 0
                    ? ('danger' as const)
                    : ('default' as const),
        },
        {
            label: 'Belum P2H',
            value: String(s.belum_p2h),
            sub: `${s.tidak_ready} unit tidak Ready`,
            tone: s.belum_p2h > 0 ? ('warning' as const) : ('default' as const),
        },
        {
            label: 'PA armada',
            value: formatPercent(pa),
            sub: 'target 90%',
            tone:
                pa !== null && pa < 90
                    ? ('danger' as const)
                    : ('default' as const),
        },
        {
            label: 'Temuan baru / open',
            value: `${s.temuan} / ${s.temuan_belum_selesai}`,
            sub: 'dari P2H hari ini',
            tone: 'default' as const,
        },
        {
            label: 'Lewat tenggat',
            value: String(s.temuan_overdue),
            sub: 'temuan open',
            tone:
                s.temuan_overdue > 0
                    ? ('danger' as const)
                    : ('default' as const),
        },
    ];

    return (
        <>
            <Head title="Ringkasan harian" />
            <div className="flex flex-col gap-5 px-4 pt-5 pb-8 lg:px-10 lg:pt-8">
                <PageHeader
                    title="Ringkasan harian"
                    description={[
                        digest.site ?? 'Semua site',
                        filters.jenis_unit ?? 'semua jenis unit',
                    ].join(' · ')}
                    actions={
                        <>
                            <Select
                                value={filters.jenis_unit ?? 'all'}
                                onValueChange={(v) =>
                                    applyFilter({
                                        jenis_unit: v === 'all' ? null : v,
                                    })
                                }
                            >
                                <SelectTrigger
                                    aria-label="Jenis unit"
                                    className="h-10 w-40"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        Semua unit
                                    </SelectItem>
                                    {jenisOptions.map((j) => (
                                        <SelectItem key={j} value={j}>
                                            {j}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {sites.length > 1 && (
                                <Select
                                    value={
                                        filters.site_id
                                            ? String(filters.site_id)
                                            : 'all'
                                    }
                                    onValueChange={(v) =>
                                        applyFilter({
                                            site_id:
                                                v === 'all' ? null : Number(v),
                                        })
                                    }
                                >
                                    <SelectTrigger
                                        aria-label="Site"
                                        className="h-10 w-40"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            Semua site
                                        </SelectItem>
                                        {sites.map((site) => (
                                            <SelectItem
                                                key={site.id}
                                                value={String(site.id)}
                                            >
                                                {site.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}
                            <div className="flex h-10 items-center rounded-full bg-card shadow-sm">
                                <button
                                    type="button"
                                    onClick={() => shiftDay(-1)}
                                    aria-label="Hari sebelumnya"
                                    className="grid size-10 place-items-center rounded-l-[10px] hover:bg-muted"
                                >
                                    <ChevronLeft className="size-4" />
                                </button>
                                <label className="relative px-2 text-sm font-semibold whitespace-nowrap">
                                    {digest.multi_hari
                                        ? digest.tanggal_label
                                        : formatDate(
                                              new Date(`${day}T00:00:00`),
                                              { withDay: true },
                                          )}
                                    <input
                                        type="date"
                                        value={day}
                                        max={today}
                                        aria-label="Pilih tanggal"
                                        onChange={(e) =>
                                            e.target.value &&
                                            applyFilter({
                                                start: e.target.value,
                                                end: e.target.value,
                                            })
                                        }
                                        className="absolute inset-0 cursor-pointer opacity-0"
                                    />
                                </label>
                                <button
                                    type="button"
                                    onClick={() => shiftDay(1)}
                                    disabled={day >= today}
                                    aria-label="Hari berikutnya"
                                    className="grid size-10 place-items-center rounded-r-[10px] hover:bg-muted disabled:opacity-40"
                                >
                                    <ChevronRight className="size-4" />
                                </button>
                            </div>
                        </>
                    }
                />
                <InputError message={errors.end} />

                <div className="grid gap-5 lg:grid-cols-[1fr_400px]">
                    <div className="min-w-0 space-y-5">
                        <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
                            {kpis.map((k) => (
                                <KpiCard
                                    key={k.label}
                                    label={k.label}
                                    value={k.value}
                                    sub={k.sub}
                                    tone={k.tone}
                                />
                            ))}
                        </div>

                        <section className="rounded-xl bg-card p-4 shadow-sm lg:p-5">
                            <h2 className="text-[15px] font-semibold">
                                Perlu tindakan
                            </h2>
                            {actions.length === 0 ? (
                                <p className="mt-2 text-sm text-muted-foreground">
                                    Tidak ada yang perlu ditindaklanjuti.
                                </p>
                            ) : (
                                <ul className="mt-2">
                                    {actions.map((a, i) => (
                                        <li key={i}>
                                            <Link
                                                href={a.href}
                                                className="flex items-center gap-3 rounded-md py-2.5 text-sm hover:bg-muted/60"
                                            >
                                                <span
                                                    className={cn(
                                                        'size-2 shrink-0 rounded-full',
                                                        a.tone === 'danger'
                                                            ? 'bg-danger'
                                                            : 'bg-warning',
                                                    )}
                                                    aria-hidden
                                                />
                                                <span className="min-w-0 flex-1">
                                                    {a.label}
                                                </span>
                                                <span className="shrink-0 text-[13px] text-muted-foreground">
                                                    {a.cta} ›
                                                </span>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>

                        <section className="rounded-xl bg-card p-4 shadow-sm lg:p-5">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <h2 className="text-[15px] font-semibold">
                                    Kebersihan unit
                                </h2>
                                <span className="text-xs text-muted-foreground">
                                    Hari sejak terakhir dicuci · kuning ≥{' '}
                                    {cuciBatas.kuning} hari, merah ≥{' '}
                                    {cuciBatas.merah} hari
                                </span>
                            </div>
                            <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
                                {(
                                    [
                                        ['merah', 'perlu dicuci'],
                                        ['kuning', 'segera dicuci'],
                                        ['hijau', 'bersih'],
                                        ['none', 'belum ada data'],
                                    ] as const
                                ).map(([k, label]) => (
                                    <span
                                        key={k}
                                        className={cn(
                                            'rounded-full px-2.5 py-1 tnum',
                                            CUCI_TONE[k],
                                        )}
                                    >
                                        {cuciCount[k]} {label}
                                    </span>
                                ))}
                            </div>
                            {cuci.length === 0 ? (
                                <p className="mt-3 text-sm text-muted-foreground">
                                    Tidak ada unit aktif.
                                </p>
                            ) : (
                                <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                                    {cuci.map((c) => (
                                        <li
                                            key={c.no_unit}
                                            className={cn(
                                                'flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm',
                                                CUCI_TONE[c.level ?? 'none'],
                                            )}
                                            title={
                                                c.tanggal
                                                    ? `Terakhir dicuci ${formatDate(new Date(`${c.tanggal}T00:00:00`))}`
                                                    : 'Belum ada data cuci'
                                            }
                                        >
                                            <span className="truncate font-semibold text-foreground">
                                                {c.no_unit}
                                            </span>
                                            <span className="shrink-0 text-xs font-semibold tnum">
                                                {c.hari === null
                                                    ? 'Belum ada data'
                                                    : c.hari === 0
                                                      ? 'Hari ini'
                                                      : `${c.hari} hari`}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>

                        <section className="rounded-xl bg-card p-4 shadow-sm lg:p-5">
                            <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                                <Sparkles className="size-4" aria-hidden />
                                Ringkasan AI
                            </h2>
                            <p className="mt-1.5 text-sm text-muted-foreground">
                                {source === 'ai'
                                    ? 'Teks WhatsApp sudah dirapikan AI. Periksa sebelum dibagikan.'
                                    : 'Rapikan bahasa teks WhatsApp dengan AI; susunan baris tetap dari template.'}
                            </p>
                            <div className="mt-3 flex flex-wrap gap-2">
                                <Button
                                    disabled={!aiEnabled || http.processing}
                                    onClick={handleAi}
                                >
                                    {http.processing && (
                                        <Loader2 className="animate-spin" />
                                    )}
                                    {http.processing
                                        ? 'Merapikan…'
                                        : source === 'ai'
                                          ? 'Buat ulang'
                                          : 'Buat ringkasan'}
                                </Button>
                                {source === 'ai' && (
                                    <Button
                                        variant="outline"
                                        onClick={() => {
                                            setText(template);
                                            setSource('template');
                                        }}
                                    >
                                        <RotateCcw />
                                        Kembali ke template
                                    </Button>
                                )}
                            </div>
                            {!aiEnabled && (
                                <p className="mt-2 text-xs text-muted-foreground">
                                    AI nonaktif — isi GEMINI_API_KEY (Google AI
                                    Studio) untuk mengaktifkan.
                                </p>
                            )}
                        </section>
                    </div>

                    {/* Teks WhatsApp — panel kanan sticky */}
                    <aside className="h-fit overflow-hidden rounded-xl bg-card shadow-sm lg:sticky lg:top-6">
                        <div className="flex items-baseline justify-between gap-2 px-4 pt-4">
                            <h2 className="text-[15px] font-semibold">
                                Teks untuk WhatsApp
                            </h2>
                            <span className="text-xs text-muted-foreground tnum">
                                {text.length} karakter
                            </span>
                        </div>
                        <div className="mt-3 bg-muted-2 p-4">
                            <Textarea
                                aria-label="Teks WhatsApp"
                                value={text}
                                onChange={(e) => setText(e.target.value)}
                                className="min-h-[360px] resize-y rounded-md bg-card text-base leading-relaxed whitespace-pre-wrap lg:text-[13px]"
                            />
                        </div>
                        <div className="space-y-2 p-4">
                            <div className="grid grid-cols-2 gap-2">
                                <Button variant="outline" onClick={handleCopy}>
                                    <ClipboardCopy />
                                    Salin teks
                                </Button>
                                <Button onClick={() => share(text)}>
                                    <Send />
                                    Buka WhatsApp
                                </Button>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <Button
                                    variant="secondary"
                                    onClick={() => handleShareImage()}
                                >
                                    <ImageDown />
                                    Bagikan gambar
                                </Button>
                                <Button
                                    variant="outline"
                                    onClick={() => handleShareImage(true)}
                                >
                                    <ClipboardCopy />
                                    Salin summary
                                </Button>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Gambar dashboard dikirim bersama caption ringkas.
                                Di HP langsung ke menu bagikan; di laptop gambar
                                langsung diunduh. Salin summary
                                hanya menyalin caption ringkasnya.
                            </p>
                            <p className="text-xs text-muted-foreground">
                                Membuka wa.me dengan teks terisi. Anda yang
                                memilih grup dan menekan kirim.
                            </p>
                        </div>
                    </aside>
                </div>
            </div>
        </>
    );
}

// ── Components ────────────────────────────────────────────────────────────────

DailySummary.layout = {
    breadcrumbs: [{ title: 'Ringkasan harian', href: '/p2h/daily-summary' }],
};
