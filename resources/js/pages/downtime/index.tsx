import { Head, router, useForm } from '@inertiajs/react';
import {
    Bus,
    Car,
    CheckCircle2,
    Clock,
    Filter,
    Plus,
    Timer,
    Trash2,
    Wrench,
    X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { DowntimeTimeline } from '@/components/downtime-timeline';
import { PageButtons } from '@/components/pagination-bar';
import { KpiCard, KpiStrip } from '@/components/pims/kpi';
import { PageHeader } from '@/components/pims/page-header';
import { Segmented } from '@/components/pims/segmented';
import { StatusPill } from '@/components/pims/status-pill';
import { SortableHead, sortParams } from '@/components/sortable-head';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

// ── Types ─────────────────────────────────────────────────────────────────────

interface DowntimeLog {
    id: number;
    unit_id: number;
    no_unit: string;
    jenis_unit: string;
    tipe: 'BD' | 'PM' | 'Servis Berkala';
    jam_mulai: string;
    jam_selesai: string | null;
    duration_hours: number | null;
    keterangan: string | null;
    progress: string | null;
    progress_status: string | null;
    progress_updated_at: string | null;
    created_by: string | null;
}

interface PaginatedLogs {
    data: DowntimeLog[];
    current_page: number;
    last_page: number;
    total: number;
    from: number | null;
    to: number | null;
}

interface UnitOption {
    id: number;
    no_unit: string;
    jenis_unit: string;
}

interface Filters {
    unit_id?: string;
    tipe?: string;
    date_from?: string;
    date_to?: string;
    status?: string;
    [key: string]: string | undefined;
}

interface Props {
    logs: PaginatedLogs;
    allUnits: UnitOption[];
    filters: Filters;
    ongoingCount: number;
    today: {
        logs: TodayLog[];
        bd_now: number;
        bd_auto: number;
        pm_now: number;
        jam_bd: number;
        jam_pm: number;
        now: string;
    };
}

type TodayLog = DowntimeLog & { otomatis: boolean };

// ── Helpers ───────────────────────────────────────────────────────────────────

function tipeConfig(tipe: DowntimeLog['tipe']) {
    switch (tipe) {
        case 'BD':
            return {
                label: 'Breakdown',
                badgeClass: 'bg-danger-soft text-danger border-danger/40   ',
            };
        case 'PM':
            return {
                label: 'Preventive Maintenance',
                badgeClass: 'bg-info-soft text-info border-info/40   ',
            };
        case 'Servis Berkala':
            return {
                label: 'Servis Berkala',
                badgeClass: 'bg-info-soft text-info border-info/40   ',
            };
    }
}

function formatDuration(hours: number | null): string {
    if (hours === null) {
        return '—';
    }

    const h = Math.floor(hours);
    const m = Math.round((hours - h) * 60);

    if (h === 0) {
        return `${m}m`;
    }

    return m > 0 ? `${h}j ${m}m` : `${h}j`;
}

function formatDatetime(dt: string | null): string {
    if (!dt) {
        return '—';
    }

    return new Date(dt).toLocaleString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Jakarta',
    }).replace(/(\d{2})\.(\d{2})/, '$1:$2');
}

// ── Form Dialog ───────────────────────────────────────────────────────────────

/** Sama dengan App\Enums\DowntimeProgress */
const DOWNTIME_PROGRESS = [
    { value: 'belum', label: 'Belum dikerjakan' },
    { value: 'dikerjakan', label: 'Dikerjakan' },
    { value: 'menunggu_part', label: 'Menunggu part' },
    { value: 'selesai', label: 'Selesai perbaikan' },
];

interface DowntimeFormData {
    unit_id: string;
    tipe: string;
    jam_mulai: string;
    jam_selesai: string;
    keterangan: string;
    progress: string;
    progress_status: string;
    [key: string]: string;
}

function DowntimeDialog({
    open,
    onClose,
    allUnits,
    editLog,
    closeOnly,
}: {
    open: boolean;
    onClose: () => void;
    allUnits: UnitOption[];
    editLog?: DowntimeLog | null;
    closeOnly?: boolean;
}) {
    const isEdit = !!editLog;

    const { data, setData, post, patch, processing, errors, reset } =
        useForm<DowntimeFormData>({
            unit_id: editLog ? String(editLog.unit_id) : '',
            tipe: editLog?.tipe ?? '',
            jam_mulai: editLog?.jam_mulai?.slice(0, 16).replace(' ', 'T') ?? '',
            jam_selesai: editLog?.jam_selesai?.slice(0, 16).replace(' ', 'T') ?? '',
            keterangan: editLog?.keterangan ?? '',
            progress: editLog?.progress ?? '',
            progress_status: editLog?.progress_status ?? '',
        });

    useEffect(() => {
        setData({
            unit_id: editLog ? String(editLog.unit_id) : '',
            tipe: editLog?.tipe ?? '',
            jam_mulai: editLog?.jam_mulai?.slice(0, 16).replace(' ', 'T') ?? '',
            jam_selesai: editLog?.jam_selesai?.slice(0, 16).replace(' ', 'T') ?? '',
            keterangan: editLog?.keterangan ?? '',
            progress: editLog?.progress ?? '',
            progress_status: editLog?.progress_status ?? '',
        });
    }, [editLog, setData]);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (isEdit) {
            patch(`/downtime/${editLog!.id}`, {
                onSuccess: () => {
                    reset();
                    onClose();
                },
            });
        } else {
            post('/downtime', {
                onSuccess: () => {
                    reset();
                    onClose();
                },
            });
        }
    };

    const title = closeOnly
        ? 'Tutup Downtime'
        : isEdit
          ? 'Edit Downtime'
          : 'Catat Downtime Baru';

    return (
        <Dialog
            open={open}
            onOpenChange={(v) => {
                if (!v) {
                    onClose();
                }
            }}
        >
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Wrench className="h-5 w-5 text-muted-foreground" />
                        {title}
                    </DialogTitle>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4">
                    {/* Unit */}
                    <div className="space-y-1.5">
                        <Label>
                            Unit <span className="text-destructive">*</span>
                        </Label>
                        <Select
                            value={data.unit_id}
                            onValueChange={(v) => setData('unit_id', v)}
                            disabled={closeOnly}
                        >
                            <SelectTrigger className="w-full">
                                <SelectValue placeholder="Pilih unit…" />
                            </SelectTrigger>
                            <SelectContent>
                                {allUnits.map((u) => (
                                    <SelectItem key={u.id} value={String(u.id)}>
                                        {u.no_unit} ({u.jenis_unit})
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        {errors.unit_id && (
                            <p className="text-xs text-destructive">
                                {errors.unit_id}
                            </p>
                        )}
                    </div>

                    {/* Tipe */}
                    {!closeOnly && (
                        <div className="space-y-1.5">
                            <Label>
                                Tipe Downtime{' '}
                                <span className="text-destructive">*</span>
                            </Label>
                            <Select
                                value={data.tipe}
                                onValueChange={(v) => setData('tipe', v)}
                            >
                                <SelectTrigger className="w-full">
                                    <SelectValue placeholder="Pilih tipe…" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="BD">
                                        Breakdown (BD)
                                    </SelectItem>
                                    <SelectItem value="PM">
                                        Preventive Maintenance (PM)
                                    </SelectItem>
                                    <SelectItem value="Servis Berkala">
                                        Servis Berkala
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                            {errors.tipe && (
                                <p className="text-xs text-destructive">
                                    {errors.tipe}
                                </p>
                            )}
                        </div>
                    )}

                    {/* Jam Mulai */}
                    {!closeOnly && (
                        <div className="space-y-1.5">
                            <Label>
                                Jam Mulai{' '}
                                <span className="text-destructive">*</span>
                            </Label>
                            <Input
                                type="datetime-local"
                                value={data.jam_mulai}
                                onChange={(e) =>
                                    setData('jam_mulai', e.target.value)
                                }
                            />
                            {errors.jam_mulai && (
                                <p className="text-xs text-destructive">
                                    {errors.jam_mulai}
                                </p>
                            )}
                        </div>
                    )}

                    {/* Jam Selesai */}
                    <div className="space-y-1.5">
                        <Label>
                            Jam Selesai
                            {closeOnly && (
                                <span className="text-destructive"> *</span>
                            )}
                            {!closeOnly && (
                                <span className="text-xs text-muted-foreground">
                                    {' '}
                                    (kosongkan jika masih berlangsung)
                                </span>
                            )}
                        </Label>
                        <Input
                            type="datetime-local"
                            value={data.jam_selesai}
                            onChange={(e) =>
                                setData('jam_selesai', e.target.value)
                            }
                            min={data.jam_mulai}
                        />
                        {errors.jam_selesai && (
                            <p className="text-xs text-destructive">
                                {errors.jam_selesai}
                            </p>
                        )}
                    </div>

                    {/* Keterangan */}
                    <div className="space-y-1.5">
                        <Label>Keterangan</Label>
                        <Textarea
                            value={data.keterangan}
                            onChange={(e) =>
                                setData('keterangan', e.target.value)
                            }
                            placeholder="Uraian singkat masalah atau pekerjaan yang dilakukan…"
                            className="min-h-[72px] text-sm"
                            maxLength={500}
                        />
                    </div>

                    {/* Progress perbaikan — tampil di Daily Report */}
                    <div className="space-y-1.5">
                        <Label>Progress perbaikan</Label>
                        <Select
                            value={data.progress_status || 'belum'}
                            onValueChange={(v) =>
                                setData('progress_status', v)
                            }
                        >
                            <SelectTrigger className="w-full">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {DOWNTIME_PROGRESS.map((o) => (
                                    <SelectItem key={o.value} value={o.value}>
                                        {o.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        {errors.progress_status && (
                            <p className="text-xs text-destructive">
                                {errors.progress_status}
                            </p>
                        )}
                        <Textarea
                            value={data.progress}
                            onChange={(e) =>
                                setData('progress', e.target.value)
                            }
                            placeholder="Catatan progress, contoh: PO part sudah terbit, estimasi datang Jumat"
                            className="min-h-[60px] text-sm"
                            maxLength={500}
                        />
                        {editLog?.progress_updated_at && (
                            <p className="text-xs text-muted-foreground">
                                Terakhir diperbarui {formatDatetime(editLog.progress_updated_at)}
                            </p>
                        )}
                        {errors.progress && (
                            <p className="text-xs text-destructive">
                                {errors.progress}
                            </p>
                        )}
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={onClose}
                        >
                            Batal
                        </Button>
                        <Button type="submit" disabled={processing}>
                            {processing
                                ? 'Menyimpan…'
                                : closeOnly
                                  ? 'Tutup Downtime'
                                  : isEdit
                                    ? 'Simpan Perubahan'
                                    : 'Catat Downtime'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

// ── Delete Confirm ────────────────────────────────────────────────────────────

function DeleteDialog({
    open,
    onClose,
    log,
}: {
    open: boolean;
    onClose: () => void;
    log: DowntimeLog | null;
}) {
    const [deleting, setDeleting] = useState(false);

    const handleDelete = () => {
        if (!log) {
            return;
        }

        setDeleting(true);
        router.delete(`/downtime/${log.id}`, {
            onFinish: () => {
                setDeleting(false);
                onClose();
            },
        });
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(v) => {
                if (!v) {
                    onClose();
                }
            }}
        >
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-destructive">
                        <Trash2 className="h-5 w-5" /> Hapus Log Downtime
                    </DialogTitle>
                </DialogHeader>
                <p className="text-sm text-muted-foreground">
                    Hapus log downtime unit <strong>{log?.no_unit}</strong>?
                    Data tidak dapat dikembalikan setelah dihapus.
                </p>
                <DialogFooter>
                    <Button variant="outline" onClick={onClose}>
                        Batal
                    </Button>
                    <Button
                        variant="destructive"
                        onClick={handleDelete}
                        disabled={deleting}
                    >
                        {deleting ? 'Menghapus…' : 'Hapus'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

/** Tabel ringkas Berlangsung / Selesai hari ini (Downtime-Desktop.png). */
function TodayList({
    logs,
    empty,
    onReady,
    onEdit,
}: {
    logs: TodayLog[];
    empty: string;
    onReady: (log: TodayLog) => void;
    onEdit: (log: TodayLog) => void;
}) {
    if (logs.length === 0) {
        return (
            <p className="rounded-xl bg-card px-4 py-10 shadow-sm text-center text-sm text-muted-foreground">
                {empty}
            </p>
        );
    }

    const statusKey = (t: TodayLog['tipe']) =>
        t === 'BD' ? 'bd' : t === 'PM' ? 'pm' : 'servis';
    const time = (dt: string) => dt.slice(11, 16);

    return (
        <div className="relative overflow-x-auto rounded-xl bg-card shadow-sm">
            <table className="w-full min-w-[820px] text-sm">
                <thead className="text-left text-[13px] text-muted-foreground">
                    <tr className="h-11">
                        <th className="px-4 font-semibold">Unit</th>
                        <th className="px-4 font-semibold">Status</th>
                        <th className="px-4 font-semibold">Waktu</th>
                        <th className="px-4 font-semibold">Durasi</th>
                        <th className="px-4 font-semibold">Sumber</th>
                        <th className="px-4 font-semibold">Keterangan</th>
                        <th className="px-4">
                            <span className="sr-only">Aksi</span>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {logs.map((log) => {
                        const ongoing = !log.jam_selesai;
                        const startsToday = log.jam_mulai.slice(0, 10) === new Date().toLocaleDateString('en-CA');

                        return (
                            <tr key={log.id} className="h-14 border-t-(length:--bw)">
                                <td className="px-4 font-semibold whitespace-nowrap tnum">{log.no_unit}</td>
                                <td className="px-4">
                                    <StatusPill status={statusKey(log.tipe)} size="sm" />
                                </td>
                                <td className="px-4 whitespace-nowrap tnum">
                                    {startsToday ? time(log.jam_mulai) : formatDatetime(log.jam_mulai)} –{' '}
                                    {ongoing ? 'berlangsung' : time(log.jam_selesai!)}
                                </td>
                                <td className="px-4 font-semibold whitespace-nowrap tnum">
                                    {ongoing ? (
                                        <LiveDuration since={log.jam_mulai} />
                                    ) : (
                                        formatDuration(log.duration_hours)
                                    )}
                                </td>
                                <td className="px-4 whitespace-nowrap text-muted-foreground">
                                    {log.otomatis ? 'Otomatis dari P2H' : 'Manual'}
                                </td>
                                <td className="max-w-[240px] truncate px-4 text-muted-foreground" title={log.keterangan ?? undefined}>
                                    {log.keterangan ?? '—'}
                                    {log.progress && (
                                        <span className="block truncate text-xs text-foreground" title={log.progress}>
                                            Progress: {log.progress}
                                        </span>
                                    )}
                                </td>
                                <td className="px-4">
                                    <div className="flex justify-end gap-1.5">
                                        {ongoing && (
                                            <Button size="sm" onClick={() => onReady(log)}>
                                                Tandai Ready
                                            </Button>
                                        )}
                                        <Button size="sm" variant="outline" onClick={() => onEdit(log)}>
                                            Ubah
                                        </Button>
                                    </div>
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

function LiveDuration({ since }: { since: string }) {
    const [now] = useState(() => Date.now());
    const hours = (now - new Date(since.replace(' ', 'T')).getTime()) / 3_600_000;

    return <>{formatDuration(Math.max(0, hours))}</>;
}

function fmtHours(hours: number) {
    const h = Math.floor(hours);
    const m = Math.round((hours - h) * 60);

    return `${h} j ${String(m).padStart(2, '0')} m`;
}

export default function DowntimeIndex({
    logs,
    allUnits,
    filters,
    today,
}: Props) {
    const [form, setForm] = useState<Filters>(filters);
    const [tab, setTab] = useState<'berlangsung' | 'selesai' | 'riwayat'>('berlangsung');
    const todayIso = new Date().toLocaleDateString('en-CA');
    const ongoingToday = today.logs.filter((l) => !l.jam_selesai);
    const doneToday = today.logs.filter((l) => l.jam_selesai);
    const [showFilter, setShowFilter] = useState(false);
    const [view, setView] = useState<'tabel' | 'linimasa'>('tabel');

    const [dialogOpen, setDialogOpen] = useState(false);
    const [editLog, setEditLog] = useState<DowntimeLog | null>(null);
    const [closeOnlyLog, setCloseOnlyLog] = useState<DowntimeLog | null>(null);
    const [deleteLog, setDeleteLog] = useState<DowntimeLog | null>(null);

    const handleFilter = () => {
        router.get(
            '/downtime',
            { ...form, ...sortParams() },
            { preserveState: true },
        );
    };

    const handleReset = () => {
        setForm({});
        router.get('/downtime', {});
    };

    const goToPage = (page: number) => {
        router.get('/downtime', { ...filters, page }, { preserveState: true });
    };

    return (
        <>
            <Head title="Downtime" />
            <div className="flex flex-col gap-5 px-4 pt-5 pb-8 lg:px-8 lg:pt-8">
                <PageHeader
                    title="Downtime"
                    description={`${formatDate(new Date(), { withDay: true })} · sekarang ${today.now}`}
                    actions={
                        <Button
                            onClick={() => {
                                setEditLog(null);
                                setDialogOpen(true);
                            }}
                        >
                            <Plus /> Catat downtime
                        </Button>
                    }
                />

                <KpiStrip cols={4}>
                    <KpiCard
                        label="Unit BD sekarang"
                        value={today.bd_now}
                        tone={today.bd_now > 0 ? 'danger' : 'default'}
                        sub={`${today.bd_auto} otomatis dari P2H tidak layak`}
                    />
                    <KpiCard
                        label="PM / servis berjalan"
                        value={today.pm_now}
                        sub="terjadwal"
                    />
                    <KpiCard
                        label="Jam BD hari ini"
                        value={fmtHours(today.jam_bd)}
                        sub={`sampai ${today.now}`}
                    />
                    <KpiCard
                        label="Jam PM/servis hari ini"
                        value={fmtHours(today.jam_pm)}
                        sub="mengurangi PA armada"
                    />
                </KpiStrip>

                {today.logs.length > 0 && (
                    <DowntimeTimeline
                        title="Linimasa hari ini · 00:00–24:00"
                        logs={today.logs}
                        dateFrom={todayIso}
                        dateTo={todayIso}
                        footnote="Garis hitam = sekarang. Batang bergaris berlanjut sampai ditandai Ready."
                    />
                )}

                <Segmented
                    label="Daftar downtime"
                    value={tab}
                    onChange={setTab}
                    className="self-start"
                    options={[
                        { value: 'berlangsung', label: `Berlangsung · ${ongoingToday.length}` },
                        { value: 'selesai', label: `Selesai hari ini · ${doneToday.length}` },
                        { value: 'riwayat', label: 'Riwayat' },
                    ]}
                />

                {tab !== 'riwayat' && (
                    <TodayList
                        logs={tab === 'berlangsung' ? ongoingToday : doneToday}
                        empty={
                            tab === 'berlangsung'
                                ? 'Tidak ada unit yang sedang downtime.'
                                : 'Belum ada downtime yang selesai hari ini.'
                        }
                        onReady={(log) => {
                            setCloseOnlyLog(log);
                            setDialogOpen(true);
                        }}
                        onEdit={(log) => {
                            setEditLog(log);
                            setDialogOpen(true);
                        }}
                    />
                )}

                {tab === 'riwayat' && (
                    <>
                <div className="flex justify-end">
                    <Button
                        variant={showFilter ? 'default' : 'outline'}
                        onClick={() => setShowFilter((v) => !v)}
                    >
                        <Filter /> Filter riwayat
                    </Button>
                </div>

                {/* ── Filter Panel ── */}
                {showFilter && (
                    <Card className="border-border">
                        <CardHeader className="pt-4 pb-2">
                            <CardTitle className="flex items-center gap-2 text-sm">
                                <Filter className="h-4 w-4" /> Filter Log
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="pt-0">
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                <div className="space-y-1.5">
                                    <Label className="text-xs text-muted-foreground">
                                        Dari Tanggal
                                    </Label>
                                    <Input
                                        type="date"
                                        value={form.date_from ?? ''}
                                        onChange={(e) =>
                                            setForm({
                                                ...form,
                                                date_from: e.target.value,
                                            })
                                        }
                                        className="h-10"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label className="text-xs text-muted-foreground">
                                        Sampai Tanggal
                                    </Label>
                                    <Input
                                        type="date"
                                        value={form.date_to ?? ''}
                                        onChange={(e) =>
                                            setForm({
                                                ...form,
                                                date_to: e.target.value,
                                            })
                                        }
                                        className="h-10"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label className="text-xs text-muted-foreground">
                                        Unit
                                    </Label>
                                    <Select
                                        value={form.unit_id ?? 'all'}
                                        onValueChange={(v) =>
                                            setForm({
                                                ...form,
                                                unit_id:
                                                    v === 'all' ? undefined : v,
                                            })
                                        }
                                    >
                                        <SelectTrigger className="h-10 w-full">
                                            <SelectValue placeholder="Semua unit" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">
                                                Semua unit
                                            </SelectItem>
                                            {allUnits.map((u) => (
                                                <SelectItem
                                                    key={u.id}
                                                    value={String(u.id)}
                                                >
                                                    {u.no_unit}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label className="text-xs text-muted-foreground">
                                        Status
                                    </Label>
                                    <Select
                                        value={form.status ?? 'all'}
                                        onValueChange={(v) =>
                                            setForm({
                                                ...form,
                                                status:
                                                    v === 'all' ? undefined : v,
                                            })
                                        }
                                    >
                                        <SelectTrigger className="h-10 w-full">
                                            <SelectValue placeholder="Semua status" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">
                                                Semua
                                            </SelectItem>
                                            <SelectItem value="ongoing">
                                                Sedang BD (Ongoing)
                                            </SelectItem>
                                            <SelectItem value="completed">
                                                Selesai
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                            <div className="mt-3 flex justify-end gap-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={handleReset}
                                    className="gap-2"
                                >
                                    <X className="h-4 w-4" /> Reset
                                </Button>
                                <Button size="sm" onClick={handleFilter}>
                                    Terapkan
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                )}

                {/* ── Tampilan: tabel / linimasa ── */}
                {logs.data.length > 0 && (
                    <Segmented
                        label="Tampilan downtime"
                        value={view}
                        onChange={setView}
                        options={[
                            { value: 'tabel', label: 'Tabel' },
                            { value: 'linimasa', label: 'Linimasa' },
                        ]}
                        className="self-start"
                    />
                )}

                {view === 'linimasa' && logs.data.length > 0 && (
                    <DowntimeTimeline
                        logs={logs.data}
                        dateFrom={filters.date_from}
                        dateTo={filters.date_to}
                    />
                )}

                {/* ── Table ── */}
                <Card
                    className={
                        view === 'linimasa' && logs.data.length > 0
                            ? 'hidden'
                            : undefined
                    }
                >
                    <CardContent className="p-0">
                        {logs.data.length === 0 ? (
                            <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
                                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted">
                                    <Wrench className="h-7 w-7 text-muted-foreground" />
                                </div>
                                <div>
                                    <p className="font-semibold">
                                        Tidak ada log downtime
                                    </p>
                                    <p className="text-sm text-muted-foreground">
                                        Catat ketika unit mengalami BD atau
                                        maintenance.
                                    </p>
                                </div>
                            </div>
                        ) : (
                            <>
                                {/* Mobile: kartu per log (tabel 8 kolom tidak muat di HP) */}
                                <div className="divide-y md:hidden">
                                    {logs.data.map((log) => {
                                        const tipe = tipeConfig(log.tipe);
                                        const isOngoing = !log.jam_selesai;

                                        return (
                                            <div
                                                key={log.id}
                                                className={cn(
                                                    'space-y-2 p-4',
                                                    isOngoing &&
                                                        'bg-danger-soft',
                                                )}
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <div>
                                                        <p className="font-semibold">
                                                            {log.no_unit}
                                                        </p>
                                                        <p className="text-xs text-muted-foreground">
                                                            {log.jenis_unit}
                                                        </p>
                                                    </div>
                                                    <Badge
                                                        variant="outline"
                                                        className={cn(
                                                            'text-xs',
                                                            tipe.badgeClass,
                                                        )}
                                                    >
                                                        {tipe.label}
                                                    </Badge>
                                                </div>
                                                <div className="grid grid-cols-2 gap-2 text-xs">
                                                    <div>
                                                        <p className="text-muted-foreground">
                                                            Mulai
                                                        </p>
                                                        <p>
                                                            {formatDatetime(
                                                                log.jam_mulai,
                                                            )}
                                                        </p>
                                                    </div>
                                                    <div>
                                                        <p className="text-muted-foreground">
                                                            Selesai
                                                        </p>
                                                        {isOngoing ? (
                                                            <p className="flex items-center gap-1 font-medium text-danger">
                                                                <Timer className="h-3 w-3" />
                                                                Sedang BD
                                                            </p>
                                                        ) : (
                                                            <p>
                                                                {formatDatetime(
                                                                    log.jam_selesai,
                                                                )}{' '}
                                                                <span className="font-medium">
                                                                    (
                                                                    {formatDuration(
                                                                        log.duration_hours,
                                                                    )}
                                                                    )
                                                                </span>
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>
                                                {log.keterangan && (
                                                    <p className="text-xs text-muted-foreground">
                                                        {log.keterangan}
                                                    </p>
                                                )}
                                                {log.progress && (
                                                    <p className="text-xs">
                                                        <span className="font-semibold">Progress:</span>{' '}
                                                        {log.progress}
                                                    </p>
                                                )}
                                                <div className="flex items-center gap-2 pt-1">
                                                    {isOngoing && (
                                                        <Button
                                                            size="sm"
                                                            variant="outline"
                                                            className="h-10 flex-1 gap-1 border-success/40 text-success"
                                                            onClick={() => {
                                                                setCloseOnlyLog(
                                                                    log,
                                                                );
                                                                setDialogOpen(
                                                                    true,
                                                                );
                                                            }}
                                                        >
                                                            <CheckCircle2 className="h-4 w-4" />
                                                            Tutup
                                                        </Button>
                                                    )}
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        className="h-10 flex-1"
                                                        onClick={() => {
                                                            setEditLog(log);
                                                            setCloseOnlyLog(
                                                                null,
                                                            );
                                                            setDialogOpen(true);
                                                        }}
                                                    >
                                                        Edit
                                                    </Button>
                                                    <Button
                                                        aria-label="Hapus log downtime"
                                                        size="sm"
                                                        variant="outline"
                                                        className="h-10 w-10 p-0 text-destructive"
                                                        onClick={() =>
                                                            setDeleteLog(log)
                                                        }
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </Button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className="hidden overflow-x-auto md:block">
                                    <table className="w-full text-sm">
                                        <thead>
                                            <tr className="border-b bg-muted/30">
                                                <SortableHead
                                                    column="unit"
                                                    plain
                                                    className="px-4 py-3 text-left font-medium text-muted-foreground"
                                                >
                                                    Unit
                                                </SortableHead>
                                                <SortableHead
                                                    column="tipe"
                                                    plain
                                                    className="px-4 py-3 text-left font-medium text-muted-foreground"
                                                >
                                                    Tipe
                                                </SortableHead>
                                                <SortableHead
                                                    column="jam_mulai"
                                                    descFirst
                                                    plain
                                                    className="px-4 py-3 text-left font-medium text-muted-foreground"
                                                >
                                                    Jam Mulai
                                                </SortableHead>
                                                <SortableHead
                                                    column="jam_selesai"
                                                    descFirst
                                                    plain
                                                    className="px-4 py-3 text-left font-medium text-muted-foreground"
                                                >
                                                    Jam Selesai
                                                </SortableHead>
                                                <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                                                    Durasi
                                                </th>
                                                <SortableHead
                                                    column="keterangan"
                                                    plain
                                                    className="px-4 py-3 text-left font-medium text-muted-foreground"
                                                >
                                                    Keterangan
                                                </SortableHead>
                                                <SortableHead
                                                    column="created_by"
                                                    plain
                                                    className="px-4 py-3 text-left font-medium text-muted-foreground"
                                                >
                                                    Dicatat oleh
                                                </SortableHead>
                                                <th className="px-4 py-3 text-right font-medium text-muted-foreground">
                                                    Aksi
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y">
                                            {logs.data.map((log) => {
                                                const tipe = tipeConfig(
                                                    log.tipe,
                                                );
                                                const isOngoing =
                                                    !log.jam_selesai;
                                                const isLV =
                                                    log.jenis_unit ===
                                                    'Light Vehicle';

                                                return (
                                                    <tr
                                                        key={log.id}
                                                        className={cn(
                                                            'transition-colors hover:bg-muted/20',
                                                            isOngoing &&
                                                                'bg-danger-soft/50',
                                                        )}
                                                    >
                                                        <td className="px-4 py-3">
                                                            <div className="flex items-center gap-2">
                                                                <div
                                                                    className={cn(
                                                                        'flex h-7 w-7 items-center justify-center rounded-md',
                                                                        isLV
                                                                            ? 'bg-info-soft'
                                                                            : 'bg-info-soft',
                                                                    )}
                                                                >
                                                                    {isLV ? (
                                                                        <Car className="h-3.5 w-3.5 text-info" />
                                                                    ) : (
                                                                        <Bus className="h-3.5 w-3.5 text-info" />
                                                                    )}
                                                                </div>
                                                                <div>
                                                                    <p className="font-semibold">
                                                                        {
                                                                            log.no_unit
                                                                        }
                                                                    </p>
                                                                    <p className="text-xs text-muted-foreground">
                                                                        {
                                                                            log.jenis_unit
                                                                        }
                                                                    </p>
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td className="px-4 py-3">
                                                            <Badge
                                                                variant="outline"
                                                                className={cn(
                                                                    'text-xs',
                                                                    tipe.badgeClass,
                                                                )}
                                                            >
                                                                {tipe.label}
                                                            </Badge>
                                                        </td>
                                                        <td className="px-4 py-3 text-xs">
                                                            <div className="flex items-center gap-1">
                                                                <Clock className="h-3 w-3 text-muted-foreground" />
                                                                {formatDatetime(
                                                                    log.jam_mulai,
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td className="px-4 py-3 text-xs">
                                                            {isOngoing ? (
                                                                <Badge
                                                                    variant="outline"
                                                                    className="gap-1 border-danger/40 bg-danger-soft text-xs text-danger"
                                                                >
                                                                    <Timer className="h-3 w-3 animate-pulse" />
                                                                    Sedang BD
                                                                </Badge>
                                                            ) : (
                                                                <div className="flex items-center gap-1">
                                                                    <CheckCircle2 className="h-3 w-3 text-success" />
                                                                    {formatDatetime(
                                                                        log.jam_selesai,
                                                                    )}
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3 font-medium">
                                                            {isOngoing ? (
                                                                <span className="text-muted-foreground">
                                                                    —
                                                                </span>
                                                            ) : (
                                                                <span
                                                                    className={cn(
                                                                        log.duration_hours &&
                                                                            log.duration_hours >
                                                                                8
                                                                            ? 'text-danger'
                                                                            : '',
                                                                    )}
                                                                >
                                                                    {formatDuration(
                                                                        log.duration_hours,
                                                                    )}
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="max-w-[200px] px-4 py-3">
                                                            <p className="truncate text-xs text-muted-foreground">
                                                                {log.keterangan ||
                                                                    '—'}
                                                            </p>
                                                            {log.progress && (
                                                                <p className="truncate text-xs" title={log.progress}>
                                                                    Progress: {log.progress}
                                                                </p>
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3 text-xs text-muted-foreground">
                                                            {log.created_by ??
                                                                '—'}
                                                        </td>
                                                        <td className="px-4 py-3">
                                                            <div className="flex items-center justify-end gap-1">
                                                                {isOngoing && (
                                                                    <Button
                                                                        size="sm"
                                                                        variant="outline"
                                                                        className="h-8 gap-1 border-success/40 px-2.5 text-xs text-success hover:bg-success-soft"
                                                                        onClick={() => {
                                                                            setCloseOnlyLog(
                                                                                log,
                                                                            );
                                                                            setDialogOpen(
                                                                                true,
                                                                            );
                                                                        }}
                                                                    >
                                                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                                                        Tutup
                                                                    </Button>
                                                                )}
                                                                <Button
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    className="h-8 px-2.5 text-xs"
                                                                    onClick={() => {
                                                                        setEditLog(
                                                                            log,
                                                                        );
                                                                        setCloseOnlyLog(
                                                                            null,
                                                                        );
                                                                        setDialogOpen(
                                                                            true,
                                                                        );
                                                                    }}
                                                                >
                                                                    Edit
                                                                </Button>
                                                                <Button
                                                                    aria-label="Hapus log downtime"
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    className="h-8 w-8 p-0 text-destructive hover:bg-destructive/10"
                                                                    onClick={() =>
                                                                        setDeleteLog(
                                                                            log,
                                                                        )
                                                                    }
                                                                >
                                                                    <Trash2 className="h-3.5 w-3.5" />
                                                                </Button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        )}
                    </CardContent>
                </Card>

                {/* ── Pagination ── */}
                {logs.last_page > 1 && (
                    <>
                        <Separator />
                        <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
                            <p className="text-xs text-muted-foreground">
                                Menampilkan {logs.from}–{logs.to} dari{' '}
                                {logs.total} log
                            </p>
                            <PageButtons
                                currentPage={logs.current_page}
                                lastPage={logs.last_page}
                                onPageChange={goToPage}
                            />
                        </div>
                    </>
                )}

                    </>
                )}
            </div>

            {/* ── Dialogs ── */}
            <DowntimeDialog
                open={dialogOpen}
                onClose={() => {
                    setDialogOpen(false);
                    setEditLog(null);
                    setCloseOnlyLog(null);
                }}
                allUnits={allUnits}
                editLog={closeOnlyLog ?? editLog}
                closeOnly={!!closeOnlyLog}
            />
            <DeleteDialog
                open={!!deleteLog}
                onClose={() => setDeleteLog(null)}
                log={deleteLog}
            />
        </>
    );
}

DowntimeIndex.layout = {
    breadcrumbs: [{ title: 'Downtime', href: '/downtime' }],
};
