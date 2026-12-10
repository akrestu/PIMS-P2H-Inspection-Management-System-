import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    Bus,
    Car,
    CheckCheck,
    ChevronLeft,
    ChevronRight,
    ClipboardList,
    Save,
} from 'lucide-react';
import InputError from '@/components/input-error';
import { PageHeader } from '@/components/pims/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

type Status = 'ready' | 'bd' | 'tidak_datang';
type Shift = 'Shift I' | 'Shift II';

type ShiftLog = {
    status: Status;
    jam_datang: string | null;
    unit_pengganti: string | null;
    keterangan: string | null;
};

type ShiftUnit = {
    id: number;
    no_unit: string;
    jenis_unit: 'Bus' | 'Light Vehicle';
    no_lambung: string | null;
    vendor: string | null;
    log: ShiftLog | null;
};

type MonthCell = {
    tanggal: string;
    shift: Shift;
    wajib: number;
    terisi: number;
};

type Props = {
    tanggal: string;
    shift: Shift;
    today: string;
    units: ShiftUnit[];
    batas: Record<Shift, string>;
    month: MonthCell[];
};

type Row = {
    unit_id: number;
    status: Status | '';
    jam_datang: string;
    unit_pengganti: string;
    keterangan: string;
};

const STATUS_LABEL: Record<Status, string> = {
    ready: 'Ready',
    bd: 'BD',
    tidak_datang: 'Tidak datang',
};

const STATUS_ACTIVE: Record<Status, string> = {
    ready: 'border-success bg-success text-white',
    bd: 'border-danger bg-danger text-white',
    tidak_datang: 'border-warning bg-warning text-white',
};

const isLate = (shift: Shift, jam: string, batas: string) => {
    if (!jam) {
        return false;
    }

    if (shift === 'Shift II' && jam < '06:00') {
        return true;
    }

    return jam > batas;
};

const shiftDate = (iso: string, delta: number) => {
    const d = new Date(`${iso}T00:00:00`);
    d.setDate(d.getDate() + delta);

    return d.toLocaleDateString('en-CA');
};

function toRow(u: ShiftUnit): Row {
    return {
        unit_id: u.id,
        status: u.log?.status ?? '',
        jam_datang: u.log?.jam_datang?.slice(0, 5) ?? '',
        unit_pengganti: u.log?.unit_pengganti ?? '',
        keterangan: u.log?.keterangan ?? '',
    };
}

// Form dibuat ulang tiap tanggal/shift berganti agar baris sesuai data server
export default function RentalShifts(props: Props) {
    return <ShiftForm key={`${props.tanggal}|${props.shift}`} {...props} />;
}

function ShiftForm({
    tanggal,
    shift,
    today,
    units,
    batas,
    month,
}: Props) {
    const form = useForm<{ tanggal: string; shift: Shift; rows: Row[] }>({
        tanggal,
        shift,
        rows: units.map(toRow),
    });
    const rows = form.data.rows;
    const errors = form.errors as Record<string, string | undefined>;

    const go = (next: { tanggal?: string; shift?: Shift }) => {
        if (
            form.isDirty &&
            !window.confirm('Perubahan belum disimpan. Tinggalkan halaman ini?')
        ) {
            return;
        }

        router.get(
            '/rental/shifts',
            { tanggal, shift, ...next },
            { preserveScroll: true },
        );
    };

    const setRow = (i: number, patch: Partial<Row>) =>
        form.setData(
            'rows',
            rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)),
        );

    const markEmptyReady = () =>
        form.setData(
            'rows',
            rows.map((r) => (r.status ? r : { ...r, status: 'ready' })),
        );

    const submit = () =>
        form.post('/rental/shifts', {
            preserveScroll: true,
            onSuccess: () => form.setDefaults(),
        });

    const count = (s: Status) => rows.filter((r) => r.status === s).length;
    const filled = rows.filter((r) => r.status).length;
    const late = units.filter(
        (u, i) =>
            u.jenis_unit === 'Bus' &&
            rows[i].status !== 'tidak_datang' &&
            isLate(shift, rows[i].jam_datang, batas[shift]),
    ).length;
    const firstError = Object.values(errors).find(Boolean);

    // Strip bulan: kelengkapan isian per tanggal (dua titik = Shift I & II)
    const days = Array.from(new Set(month.map((m) => m.tanggal)));
    const cellTone = (c?: MonthCell) =>
        !c || c.wajib === 0
            ? 'bg-muted'
            : c.terisi >= c.wajib
              ? 'bg-success'
              : c.terisi > 0
                ? 'bg-warning'
                : 'bg-danger';

    return (
        <>
            <Head title="Status shift rental" />
            <div className="flex flex-col gap-5 px-4 pt-5 pb-28 lg:px-10 lg:pt-8">
                <PageHeader
                    title="Status shift rental"
                    description={`Shift I 06:00–18:00 (bus datang ≤ ${batas['Shift I']}) · Shift II 18:00–06:00 (bus datang ≤ ${batas['Shift II']})`}
                />

                <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-1 rounded-full bg-card p-1 shadow-sm">
                        <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Hari sebelumnya"
                            onClick={() => go({ tanggal: shiftDate(tanggal, -1) })}
                        >
                            <ChevronLeft />
                        </Button>
                        <Input
                            type="date"
                            value={tanggal}
                            max={today}
                            onChange={(e) =>
                                e.target.value && go({ tanggal: e.target.value })
                            }
                            className="h-9 w-40 border-0 shadow-none"
                            aria-label="Tanggal"
                        />
                        <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Hari berikutnya"
                            disabled={tanggal >= today}
                            onClick={() => go({ tanggal: shiftDate(tanggal, 1) })}
                        >
                            <ChevronRight />
                        </Button>
                    </div>
                    <div
                        role="group"
                        aria-label="Shift"
                        className="inline-flex rounded-full bg-card p-1 shadow-sm"
                    >
                        {(['Shift I', 'Shift II'] as const).map((s) => (
                            <button
                                key={s}
                                type="button"
                                aria-pressed={shift === s}
                                onClick={() => s !== shift && go({ shift: s })}
                                className={cn(
                                    'rounded-full px-4 py-1.5 text-sm font-medium',
                                    shift === s
                                        ? 'bg-primary text-primary-foreground'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                {s}
                            </button>
                        ))}
                    </div>
                    <span className="text-sm text-muted-foreground">
                        {formatDate(`${tanggal}T00:00:00`, { withDay: true })}
                    </span>
                </div>

                {days.length > 0 && (
                    <div className="rounded-xl bg-card p-4 shadow-sm">
                        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                            <span className="font-medium text-foreground">
                                Kelengkapan bulan ini
                            </span>
                            <span className="flex items-center gap-1">
                                <i className="size-2 rounded-full bg-success" /> lengkap
                            </span>
                            <span className="flex items-center gap-1">
                                <i className="size-2 rounded-full bg-warning" /> sebagian
                            </span>
                            <span className="flex items-center gap-1">
                                <i className="size-2 rounded-full bg-danger" /> belum diisi
                            </span>
                            <span>atas = Shift I, bawah = Shift II</span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                            {days.map((d) => {
                                const s1 = month.find(
                                    (m) => m.tanggal === d && m.shift === 'Shift I',
                                );
                                const s2 = month.find(
                                    (m) => m.tanggal === d && m.shift === 'Shift II',
                                );

                                return (
                                    <button
                                        key={d}
                                        type="button"
                                        onClick={() => go({ tanggal: d })}
                                        title={`${d} · Shift I ${s1?.terisi ?? 0}/${s1?.wajib ?? 0} · Shift II ${s2?.terisi ?? 0}/${s2?.wajib ?? 0}`}
                                        className={cn(
                                            'flex w-8 flex-col items-center gap-0.5 rounded-md py-1 text-[11px] tnum hover:bg-muted',
                                            d === tanggal &&
                                                'bg-muted font-bold ring-1 ring-foreground/20',
                                        )}
                                    >
                                        {Number(d.slice(8))}
                                        <i className={cn('h-1 w-4 rounded-full', cellTone(s1))} />
                                        <i className={cn('h-1 w-4 rounded-full', cellTone(s2))} />
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                {units.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 rounded-xl bg-card py-14 text-center shadow-sm">
                        <ClipboardList className="size-8 text-muted-foreground" />
                        <p className="font-medium">
                            Tidak ada unit rental dengan kontrak aktif di tanggal
                            ini
                        </p>
                        <p className="text-sm text-muted-foreground">
                            Atur periode kontrak di{' '}
                            <Link href="/rental/contracts" className="underline">
                                Kontrak unit
                            </Link>
                            .
                        </p>
                    </div>
                ) : (
                    <>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                            <span className="font-semibold">
                                {filled} dari {rows.length} unit terisi
                            </span>
                            <span className="text-success">
                                Ready {count('ready')}
                            </span>
                            <span className="text-danger">BD {count('bd')}</span>
                            <span className="text-warning">
                                Tidak datang {count('tidak_datang')}
                            </span>
                            <span className="text-muted-foreground">
                                Bus terlambat {late}
                            </span>
                        </div>

                        <div className="overflow-hidden rounded-xl bg-card shadow-sm">
                            <ul className="divide-y">
                                {units.map((u, i) => {
                                    const row = rows[i];
                                    const isBus = u.jenis_unit === 'Bus';
                                    const statuses: Status[] = isBus
                                        ? ['ready', 'bd', 'tidak_datang']
                                        : ['ready', 'bd'];
                                    const lateNow =
                                        isBus &&
                                        row.status !== 'tidak_datang' &&
                                        isLate(shift, row.jam_datang, batas[shift]);

                                    return (
                                        <li
                                            key={u.id}
                                            className={cn(
                                                'grid gap-3 px-4 py-3 lg:grid-cols-[180px_auto_1fr] lg:items-start',
                                                !row.status && 'bg-warning-soft/40',
                                            )}
                                        >
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5 font-semibold tnum">
                                                    {isBus ? (
                                                        <Bus className="size-4 shrink-0 text-warning" />
                                                    ) : (
                                                        <Car className="size-4 shrink-0 text-info" />
                                                    )}
                                                    {u.no_unit}
                                                </div>
                                                <div className="truncate text-xs text-muted-foreground">
                                                    {u.vendor ?? '—'}
                                                </div>
                                            </div>

                                            <div className="flex flex-wrap gap-1.5">
                                                {statuses.map((s) => (
                                                    <button
                                                        key={s}
                                                        type="button"
                                                        aria-pressed={row.status === s}
                                                        onClick={() =>
                                                            setRow(i, {
                                                                status:
                                                                    row.status === s ? '' : s,
                                                            })
                                                        }
                                                        className={cn(
                                                            'rounded-full border px-3 py-1 text-xs font-semibold',
                                                            row.status === s
                                                                ? STATUS_ACTIVE[s]
                                                                : 'border-border hover:border-foreground/30',
                                                        )}
                                                    >
                                                        {STATUS_LABEL[s]}
                                                    </button>
                                                ))}
                                            </div>

                                            <div className="grid gap-2 sm:grid-cols-3">
                                                {isBus && row.status !== 'tidak_datang' ? (
                                                    <div>
                                                        <div className="flex items-center gap-2">
                                                            <Input
                                                                type="time"
                                                                aria-label={`Jam datang ${u.no_unit}`}
                                                                value={row.jam_datang}
                                                                onChange={(e) =>
                                                                    setRow(i, {
                                                                        jam_datang: e.target.value,
                                                                    })
                                                                }
                                                                className="h-9"
                                                            />
                                                            {row.jam_datang && (
                                                                <span
                                                                    className={cn(
                                                                        'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                                        lateNow
                                                                            ? 'bg-danger-soft text-danger'
                                                                            : 'bg-success-soft text-success',
                                                                    )}
                                                                >
                                                                    {lateNow ? 'Terlambat' : 'Tepat'}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <InputError
                                                            message={errors[`rows.${i}.jam_datang`]}
                                                        />
                                                    </div>
                                                ) : (
                                                    <span className="hidden sm:block" />
                                                )}
                                                {row.status === 'ready' ? (
                                                    <Input
                                                        aria-label={`Unit pengganti ${u.no_unit}`}
                                                        placeholder="Unit pengganti (bila ada)"
                                                        value={row.unit_pengganti}
                                                        onChange={(e) =>
                                                            setRow(i, {
                                                                unit_pengganti: e.target.value,
                                                            })
                                                        }
                                                        className="h-9"
                                                    />
                                                ) : (
                                                    <span className="hidden sm:block" />
                                                )}
                                                <Input
                                                    aria-label={`Keterangan ${u.no_unit}`}
                                                    placeholder="Keterangan"
                                                    value={row.keterangan}
                                                    onChange={(e) =>
                                                        setRow(i, {
                                                            keterangan: e.target.value,
                                                        })
                                                    }
                                                    className="h-9"
                                                />
                                                <InputError
                                                    className="sm:col-span-3"
                                                    message={errors[`rows.${i}.status`]}
                                                />
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    </>
                )}
            </div>

            {units.length > 0 && (
                <div className="fixed right-0 bottom-0 left-0 z-30 border-t bg-background/95 px-4 py-3 backdrop-blur lg:left-[var(--shell-left,264px)] lg:px-10">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="mr-auto text-sm text-muted-foreground">
                            {firstError ? (
                                <span className="text-danger">{firstError}</span>
                            ) : form.isDirty ? (
                                'Ada perubahan yang belum disimpan'
                            ) : (
                                `${tanggal} · ${shift}`
                            )}
                        </span>
                        <Button
                            variant="outline"
                            onClick={markEmptyReady}
                            disabled={filled === rows.length}
                        >
                            <CheckCheck /> Yang kosong → Ready
                        </Button>
                        <Button onClick={submit} disabled={form.processing}>
                            <Save /> {form.processing ? 'Menyimpan…' : 'Simpan'}
                        </Button>
                    </div>
                </div>
            )}
        </>
    );
}
