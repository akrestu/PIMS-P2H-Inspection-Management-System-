import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import {
    AlertTriangle,
    Bus,
    Car,
    FileDown,
    FileSpreadsheet,
    Receipt,
} from 'lucide-react';
import { useState } from 'react';
import InputError from '@/components/input-error';
import { KpiCard } from '@/components/pims/kpi';
import { PageHeader } from '@/components/pims/page-header';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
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
import {
    Table,
    TableBody,
    TableCell,
    TableFooter,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { formatNumber, formatRupiah } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Vendor } from '@/types/pims';

type Counts = {
    shift_kontrak: number;
    ready: number;
    bd: number;
    tidak_datang: number;
    belum_diisi: number;
    pengganti: number;
    terlambat: number;
    nilai_kontrak: number;
    potongan: number;
    belum_diisi_nilai: number;
    tagihan: number;
};

type UnitRow = Counts & {
    unit: {
        id: number;
        no_unit: string;
        jenis_unit: 'Bus' | 'Light Vehicle';
        no_lambung: string | null;
    };
    no_kontrak: string[];
    tarif_bulanan: number[];
};

type VendorGroup = {
    vendor: Pick<Vendor, 'id' | 'nama' | 'pic' | 'no_hp'> | null;
    register: string | null;
    units: UnitRow[];
    total: Counts & { unit: number };
    invoice: {
        no_invoice: string | null;
        nominal: number;
        catatan: string | null;
        selisih: number;
    } | null;
};

type Props = {
    rekap: {
        bulan: string;
        hari: number;
        shift_per_bulan: number;
        vendors: VendorGroup[];
        total: Counts & { unit: number };
    };
    vendors: Pick<Vendor, 'id' | 'nama'>[];
    filters: { bulan: string; vendor_id: number | null };
};

const monthLabel = (bulan: string) =>
    new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(
        new Date(`${bulan}-01T00:00:00`),
    );

function VendorInvoiceForm({
    group,
    bulan,
}: {
    group: VendorGroup;
    bulan: string;
}) {
    const form = useForm({
        vendor_id: group.vendor?.id ?? 0,
        periode: bulan,
        no_invoice: group.invoice?.no_invoice ?? '',
        nominal: group.invoice ? String(group.invoice.nominal) : '',
        catatan: group.invoice?.catatan ?? '',
    });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((d) => ({ ...d, nominal: d.nominal === '' ? null : d.nominal }));
        form.post('/rental/invoices/vendor', {
            preserveScroll: true,
            onSuccess: () => form.setDefaults(),
        });
    };

    const selisih =
        form.data.nominal === ''
            ? null
            : Math.round(Number(form.data.nominal) - group.total.tagihan);

    return (
        <form
            onSubmit={submit}
            className="grid gap-3 border-t bg-muted/40 px-4 py-4 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end"
        >
            <div className="grid gap-1.5">
                <Label htmlFor={`inv-${group.vendor?.id}`}>No. invoice vendor</Label>
                <Input
                    id={`inv-${group.vendor?.id}`}
                    value={form.data.no_invoice}
                    onChange={(e) => form.setData('no_invoice', e.target.value)}
                />
            </div>
            <div className="grid gap-1.5">
                <Label htmlFor={`nom-${group.vendor?.id}`}>Nominal tagihan vendor (Rp)</Label>
                <Input
                    id={`nom-${group.vendor?.id}`}
                    type="number"
                    min={0}
                    step="any"
                    value={form.data.nominal}
                    onChange={(e) => form.setData('nominal', e.target.value)}
                />
                <InputError message={form.errors.nominal} />
            </div>
            <div className="grid gap-1.5">
                <Label htmlFor={`cat-${group.vendor?.id}`}>Catatan</Label>
                <Input
                    id={`cat-${group.vendor?.id}`}
                    value={form.data.catatan}
                    onChange={(e) => form.setData('catatan', e.target.value)}
                />
            </div>
            <Button type="submit" disabled={form.processing || !form.isDirty}>
                Simpan
            </Button>
            {selisih !== null && (
                <p
                    className={cn(
                        'text-sm font-medium sm:col-span-4',
                        selisih === 0
                            ? 'text-success'
                            : selisih > 0
                              ? 'text-danger'
                              : 'text-warning',
                    )}
                >
                    {selisih === 0
                        ? 'Tagihan vendor sama dengan hitungan PIMS.'
                        : selisih > 0
                          ? `Tagihan vendor lebih besar ${formatRupiah(selisih)} dari hitungan PIMS.`
                          : `Tagihan vendor lebih kecil ${formatRupiah(-selisih)} dari hitungan PIMS.`}
                </p>
            )}
        </form>
    );
}

const SIGNER_KEY = 'pims.rental.signers';

type Signers = {
    ttd1_nama: string;
    ttd1_jabatan: string;
    ttd2_nama: string;
    ttd2_jabatan: string;
};

function readSigners(fallbackName: string): Signers {
    const base = {
        ttd1_nama: fallbackName,
        ttd1_jabatan: 'Admin PIMS',
        ttd2_nama: '',
        ttd2_jabatan: 'HRGA Officer',
    };

    try {
        return { ...base, ...JSON.parse(localStorage.getItem(SIGNER_KEY) ?? '{}') };
    } catch {
        return base;
    }
}

function DownloadDialog({
    open,
    onOpenChange,
    filters,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    filters: Props['filters'];
}) {
    const { auth } = usePage<{ auth: { user: { name: string } | null } }>().props;
    const [s, setS] = useState<Signers>(() => readSigners(auth.user?.name ?? ''));

    const set = (k: keyof Signers, v: string) => setS((p) => ({ ...p, [k]: v }));

    const download = (format: 'pdf' | 'excel') => {
        try {
            localStorage.setItem(SIGNER_KEY, JSON.stringify(s));
        } catch {
            // penyimpanan diblokir: isian hanya berlaku sekali
        }

        const params = new URLSearchParams({
            bulan: filters.bulan,
            ...(filters.vendor_id ? { vendor_id: String(filters.vendor_id) } : {}),
            ...s,
        });
        window.location.href = `/rental/invoices/${format}?${params.toString()}`;
        onOpenChange(false);
    };

    const field = (k: keyof Signers, label: string) => (
        <div className="grid gap-1.5">
            <Label htmlFor={k}>{label}</Label>
            <Input id={k} value={s[k]} onChange={(e) => set(k, e.target.value)} />
        </div>
    );

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Unduh laporan tagihan</DialogTitle>
                    <DialogDescription>
                        Berisi rekap tagihan, timesheet per shift, dan rincian
                        kejadian. Isi penanda tangan laporan.
                    </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 sm:grid-cols-2">
                    <fieldset className="grid gap-3">
                        <legend className="mb-1 text-sm font-semibold">Dibuat oleh</legend>
                        {field('ttd1_nama', 'Nama')}
                        {field('ttd1_jabatan', 'Jabatan')}
                    </fieldset>
                    <fieldset className="grid gap-3">
                        <legend className="mb-1 text-sm font-semibold">Diperiksa oleh</legend>
                        {field('ttd2_nama', 'Nama')}
                        {field('ttd2_jabatan', 'Jabatan')}
                    </fieldset>
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => download('excel')}>
                        <FileSpreadsheet /> Excel
                    </Button>
                    <Button onClick={() => download('pdf')}>
                        <FileDown /> PDF
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default function RentalInvoices({ rekap, vendors, filters }: Props) {
    const [downloadOpen, setDownloadOpen] = useState(false);
    const apply = (next: Partial<{ bulan: string; vendor_id: string }>) => {
        const params = {
            bulan: filters.bulan,
            vendor_id: filters.vendor_id ? String(filters.vendor_id) : '',
            ...next,
        };

        router.get(
            '/rental/invoices',
            Object.fromEntries(Object.entries(params).filter(([, v]) => v)),
            { preserveState: false },
        );
    };

    const t = rekap.total;

    return (
        <>
            <Head title="Rekap tagihan rental" />
            <div className="flex flex-col gap-5 px-4 pt-5 pb-8 lg:px-10 lg:pt-8">
                <PageHeader
                    title="Rekap tagihan rental"
                    description={`${monthLabel(rekap.bulan)} · ${rekap.hari} hari · ${rekap.shift_per_bulan} shift · tarif per shift = tarif bulanan ÷ ${rekap.shift_per_bulan}`}
                    actions={
                        <Button
                            onClick={() => setDownloadOpen(true)}
                            disabled={rekap.vendors.length === 0}
                        >
                            <FileDown /> Unduh laporan
                        </Button>
                    }
                />
                <DownloadDialog
                    open={downloadOpen}
                    onOpenChange={setDownloadOpen}
                    filters={filters}
                />

                <div className="flex flex-wrap items-center gap-3">
                    <Input
                        type="month"
                        value={filters.bulan}
                        onChange={(e) =>
                            e.target.value && apply({ bulan: e.target.value })
                        }
                        className="w-44"
                        aria-label="Bulan"
                    />
                    <Select
                        value={filters.vendor_id ? String(filters.vendor_id) : 'all'}
                        onValueChange={(v) =>
                            apply({ vendor_id: v === 'all' ? '' : v })
                        }
                    >
                        <SelectTrigger className="w-56">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Semua vendor</SelectItem>
                            {vendors.map((v) => (
                                <SelectItem key={v.id} value={String(v.id)}>
                                    {v.nama}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>

                {t.belum_diisi > 0 && (
                    <div className="flex items-start gap-3 rounded-xl bg-warning-soft px-4 py-3 text-sm">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
                        <p>
                            <b>{formatNumber(t.belum_diisi, 0)} shift belum diisi</b>{' '}
                            (senilai {formatRupiah(t.belum_diisi_nilai)}) dan belum
                            ditagihkan. Lengkapi di{' '}
                            <Link
                                href={`/rental/shifts?tanggal=${rekap.bulan}-01&shift=Shift%20I`}
                                className="font-medium underline"
                            >
                                Status shift
                            </Link>
                            .
                        </p>
                    </div>
                )}

                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <KpiCard label="Nilai kontrak" value={formatRupiah(t.nilai_kontrak)} />
                    <KpiCard
                        label="Potongan BD / tidak datang"
                        value={formatRupiah(t.potongan)}
                    />
                    <KpiCard label="Total tagihan" value={formatRupiah(t.tagihan)} />
                    <KpiCard
                        label="Shift ready"
                        value={`${formatNumber(t.ready, 0)} / ${formatNumber(t.shift_kontrak, 0)}`}
                    />
                </div>

                {rekap.vendors.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 rounded-xl bg-card py-14 text-center shadow-sm">
                        <Receipt className="size-8 text-muted-foreground" />
                        <p className="font-medium">
                            Tidak ada unit rental dengan kontrak di bulan ini
                        </p>
                    </div>
                ) : (
                    rekap.vendors.map((g) => (
                        <section
                            key={g.vendor?.id ?? 0}
                            className="overflow-hidden rounded-xl bg-card shadow-sm"
                        >
                            <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3">
                                <h2 className="text-lg font-semibold">
                                    {g.vendor?.nama ?? 'Tanpa vendor'}
                                </h2>
                                <span className="text-sm text-muted-foreground">
                                    {g.total.unit} unit
                                    {g.vendor?.pic ? ` · PIC ${g.vendor.pic}` : ''}
                                    {g.vendor?.no_hp ? ` · ${g.vendor.no_hp}` : ''}
                                </span>
                                <span
                                    className={cn(
                                        'rounded-full px-2 py-0.5 text-xs font-medium',
                                        g.register
                                            ? 'bg-muted text-foreground tnum'
                                            : 'text-muted-foreground',
                                    )}
                                    title="Nomor register terbit saat laporan pertama kali diunduh"
                                >
                                    {g.register
                                        ? `No. ${g.register}`
                                        : 'No. register terbit saat laporan diunduh'}
                                </span>
                                <span className="ml-auto text-lg font-bold tnum">
                                    {formatRupiah(g.total.tagihan)}
                                </span>
                            </header>
                            <div className="overflow-x-auto">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="hover:bg-transparent">
                                            <TableHead className="pl-4">Unit</TableHead>
                                            <TableHead className="text-right">Tarif/bln</TableHead>
                                            <TableHead className="text-right">Shift kontrak</TableHead>
                                            <TableHead className="text-right">Ready</TableHead>
                                            <TableHead className="text-right">BD</TableHead>
                                            <TableHead className="text-right">Tdk datang</TableHead>
                                            <TableHead className="text-right">Blm diisi</TableHead>
                                            <TableHead className="text-right">Terlambat</TableHead>
                                            <TableHead className="text-right">Potongan</TableHead>
                                            <TableHead className="pr-4 text-right">Tagihan</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {g.units.map((u) => (
                                            <TableRow key={u.unit.id}>
                                                <TableCell className="pl-4">
                                                    <span className="flex items-center gap-1.5 font-semibold tnum">
                                                        {u.unit.jenis_unit === 'Bus' ? (
                                                            <Bus className="size-4 text-warning" />
                                                        ) : (
                                                            <Car className="size-4 text-info" />
                                                        )}
                                                        {u.unit.no_unit}
                                                    </span>
                                                    {u.pengganti > 0 && (
                                                        <span className="text-xs text-muted-foreground">
                                                            {u.pengganti} shift unit pengganti
                                                        </span>
                                                    )}
                                                </TableCell>
                                                <TableCell className="text-right tnum">
                                                    {u.tarif_bulanan
                                                        .map((x) => formatRupiah(x))
                                                        .join(' / ')}
                                                </TableCell>
                                                <TableCell className="text-right tnum">{u.shift_kontrak}</TableCell>
                                                <TableCell className="text-right text-success tnum">{u.ready}</TableCell>
                                                <TableCell className="text-right text-danger tnum">{u.bd || '—'}</TableCell>
                                                <TableCell className="text-right text-warning tnum">
                                                    {u.unit.jenis_unit === 'Bus' ? u.tidak_datang || '—' : ''}
                                                </TableCell>
                                                <TableCell
                                                    className={cn(
                                                        'text-right tnum',
                                                        u.belum_diisi > 0 && 'font-semibold text-warning',
                                                    )}
                                                >
                                                    {u.belum_diisi || '—'}
                                                </TableCell>
                                                <TableCell className="text-right tnum">
                                                    {u.unit.jenis_unit === 'Bus' ? u.terlambat || '—' : ''}
                                                </TableCell>
                                                <TableCell className="text-right tnum">
                                                    {u.potongan ? formatRupiah(u.potongan, 2) : '—'}
                                                </TableCell>
                                                <TableCell className="pr-4 text-right font-semibold tnum">
                                                    {formatRupiah(u.tagihan, 2)}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                    <TableFooter>
                                        <TableRow>
                                            <TableCell className="pl-4 font-semibold">Total</TableCell>
                                            <TableCell />
                                            <TableCell className="text-right tnum">{g.total.shift_kontrak}</TableCell>
                                            <TableCell className="text-right tnum">{g.total.ready}</TableCell>
                                            <TableCell className="text-right tnum">{g.total.bd}</TableCell>
                                            <TableCell className="text-right tnum">{g.total.tidak_datang}</TableCell>
                                            <TableCell className="text-right tnum">{g.total.belum_diisi}</TableCell>
                                            <TableCell className="text-right tnum">{g.total.terlambat}</TableCell>
                                            <TableCell className="text-right tnum">{formatRupiah(g.total.potongan)}</TableCell>
                                            <TableCell className="pr-4 text-right font-bold tnum">
                                                {formatRupiah(g.total.tagihan)}
                                            </TableCell>
                                        </TableRow>
                                    </TableFooter>
                                </Table>
                            </div>
                            {g.vendor && (
                                <VendorInvoiceForm
                                    key={`${rekap.bulan}-${g.vendor.id}`}
                                    group={g}
                                    bulan={rekap.bulan}
                                />
                            )}
                        </section>
                    ))
                )}
            </div>
        </>
    );
}
