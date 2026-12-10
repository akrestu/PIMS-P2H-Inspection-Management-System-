import { Head, Link, router, useForm } from '@inertiajs/react';
import { Bus, Car, FileSignature, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import InputError from '@/components/input-error';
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
import { Textarea } from '@/components/ui/textarea';
import { formatDate, formatRupiah } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { RentalContract, Unit, Vendor } from '@/types/pims';

type RentalUnit = Pick<
    Unit,
    'id' | 'no_unit' | 'jenis_unit' | 'no_lambung' | 'status' | 'vendor'
> & { rental_contracts: RentalContract[] };

type Props = {
    units: RentalUnit[];
    vendors: Pick<Vendor, 'id' | 'nama'>[];
    filters: { search?: string; vendor_id?: string };
    today: string;
};

const covers = (c: RentalContract, day: string) =>
    c.mulai <= day && (c.selesai === null || c.selesai >= day);

function ContractDialog({
    unit,
    contract,
    open,
    onOpenChange,
}: {
    unit: RentalUnit | null;
    contract: RentalContract | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const form = useForm({
        unit_id: unit?.id ?? 0,
        no_kontrak: contract?.no_kontrak ?? '',
        mulai: contract?.mulai ?? '',
        selesai: contract?.selesai ?? '',
        tarif_bulanan: contract ? String(Number(contract.tarif_bulanan)) : '',
        keterangan: contract?.keterangan ?? '',
    });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((d) => ({ ...d, selesai: d.selesai || null }));
        const opts = {
            preserveScroll: true,
            onSuccess: () => onOpenChange(false),
        };

        if (contract) {
            form.put(`/rental/contracts/${contract.id}`, opts);
        } else {
            form.post('/rental/contracts', opts);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>
                            {contract ? 'Edit periode kontrak' : 'Tambah periode kontrak'}
                        </DialogTitle>
                        <DialogDescription>
                            Unit {unit?.no_unit}. Bila tarif berubah, tutup
                            periode lama lalu tambah periode baru.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-1.5">
                        <Label htmlFor="no_kontrak">No. kontrak</Label>
                        <Input
                            id="no_kontrak"
                            value={form.data.no_kontrak}
                            onChange={(e) =>
                                form.setData('no_kontrak', e.target.value)
                            }
                        />
                        <InputError message={form.errors.no_kontrak} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="grid gap-1.5">
                            <Label htmlFor="mulai">
                                Mulai <span className="text-destructive">*</span>
                            </Label>
                            <Input
                                id="mulai"
                                type="date"
                                value={form.data.mulai}
                                onChange={(e) =>
                                    form.setData('mulai', e.target.value)
                                }
                                required
                            />
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="selesai">Selesai</Label>
                            <Input
                                id="selesai"
                                type="date"
                                value={form.data.selesai}
                                min={form.data.mulai || undefined}
                                onChange={(e) =>
                                    form.setData('selesai', e.target.value)
                                }
                            />
                        </div>
                        <InputError
                            className="col-span-2"
                            message={form.errors.mulai ?? form.errors.selesai}
                        />
                        <p className="col-span-2 -mt-1 text-xs text-muted-foreground">
                            Kosongkan tanggal selesai bila kontrak masih
                            berjalan.
                        </p>
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="tarif_bulanan">
                            Tarif per bulan (Rp){' '}
                            <span className="text-destructive">*</span>
                        </Label>
                        <Input
                            id="tarif_bulanan"
                            type="number"
                            min={0}
                            step="any"
                            inputMode="decimal"
                            value={form.data.tarif_bulanan}
                            onChange={(e) =>
                                form.setData('tarif_bulanan', e.target.value)
                            }
                            required
                        />
                        {form.data.tarif_bulanan !== '' && (
                            <p className="text-xs text-muted-foreground">
                                {formatRupiah(form.data.tarif_bulanan, 2)}
                            </p>
                        )}
                        <InputError message={form.errors.tarif_bulanan} />
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="keterangan">Keterangan</Label>
                        <Textarea
                            id="keterangan"
                            rows={2}
                            value={form.data.keterangan}
                            onChange={(e) =>
                                form.setData('keterangan', e.target.value)
                            }
                        />
                        <InputError
                            message={form.errors.keterangan ?? form.errors.unit_id}
                        />
                    </div>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                        >
                            Batal
                        </Button>
                        <Button type="submit" disabled={form.processing}>
                            {form.processing ? 'Menyimpan…' : 'Simpan'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export default function RentalContracts({
    units,
    vendors,
    filters,
    today,
}: Props) {
    const [search, setSearch] = useState(filters.search ?? '');
    const [dialog, setDialog] = useState<{
        unit: RentalUnit;
        contract: RentalContract | null;
    } | null>(null);
    const [deleting, setDeleting] = useState<RentalContract | null>(null);
    const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(
        () => () => {
            if (debounce.current) {
                clearTimeout(debounce.current);
            }
        },
        [],
    );

    const apply = (next: { search?: string; vendor_id?: string }) => {
        const params = { ...filters, ...next };

        router.get(
            '/rental/contracts',
            Object.fromEntries(Object.entries(params).filter(([, v]) => v)),
            { preserveState: true, replace: true },
        );
    };

    const onSearch = (value: string) => {
        setSearch(value);

        if (debounce.current) {
            clearTimeout(debounce.current);
        }

        debounce.current = setTimeout(() => apply({ search: value }), 350);
    };

    const withoutActive = units.filter(
        (u) => !u.rental_contracts.some((c) => covers(c, today)),
    ).length;

    return (
        <>
            <Head title="Kontrak unit rental" />
            <div className="flex flex-col gap-5 px-4 pt-5 pb-8 lg:px-10 lg:pt-8">
                <PageHeader
                    title="Kontrak unit rental"
                    description={`${units.length} unit rental${withoutActive ? ` · ${withoutActive} tanpa kontrak aktif hari ini` : ''}`}
                />

                <div className="flex flex-wrap items-center gap-3">
                    <div className="relative min-w-[200px] flex-1 sm:max-w-sm">
                        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            value={search}
                            onChange={(e) => onSearch(e.target.value)}
                            placeholder="Cari no. unit…"
                            className="pl-9"
                        />
                    </div>
                    <Select
                        value={filters.vendor_id ?? 'all'}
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

                {units.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 rounded-xl bg-card py-14 text-center shadow-sm">
                        <FileSignature className="size-8 text-muted-foreground" />
                        <p className="font-medium">Belum ada unit rental</p>
                        <p className="max-w-sm text-sm text-muted-foreground">
                            Tandai unit sebagai Rental dan pilih vendornya di{' '}
                            <Link href="/units" className="underline">
                                Master unit
                            </Link>
                            .
                        </p>
                    </div>
                ) : (
                    <div className="grid gap-4">
                        {units.map((u) => {
                            const active = u.rental_contracts.find((c) =>
                                covers(c, today),
                            );

                            return (
                                <section
                                    key={u.id}
                                    className="rounded-xl bg-card shadow-sm"
                                >
                                    <header className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
                                        {u.jenis_unit === 'Bus' ? (
                                            <Bus className="size-4 text-warning" />
                                        ) : (
                                            <Car className="size-4 text-info" />
                                        )}
                                        <span className="font-semibold tnum">
                                            {u.no_unit}
                                        </span>
                                        <span className="text-sm text-muted-foreground">
                                            {u.vendor?.nama ?? '—'}
                                        </span>
                                        <span
                                            className={cn(
                                                'rounded-full px-2 py-0.5 text-xs font-medium',
                                                active
                                                    ? 'bg-success-soft text-success'
                                                    : 'bg-warning-soft text-warning',
                                            )}
                                        >
                                            {active
                                                ? `Aktif · ${formatRupiah(active.tarif_bulanan)}/bln`
                                                : 'Tidak ada kontrak aktif'}
                                        </span>
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            className="ml-auto"
                                            onClick={() =>
                                                setDialog({
                                                    unit: u,
                                                    contract: null,
                                                })
                                            }
                                        >
                                            <Plus /> Periode
                                        </Button>
                                    </header>
                                    {u.rental_contracts.length === 0 ? (
                                        <p className="px-4 py-4 text-sm text-muted-foreground">
                                            Belum ada periode kontrak. Unit
                                            tanpa kontrak tidak ditagihkan.
                                        </p>
                                    ) : (
                                        <ul className="divide-y">
                                            {u.rental_contracts.map((c) => (
                                                <li
                                                    key={c.id}
                                                    className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm"
                                                >
                                                    <span className="min-w-[200px] tnum">
                                                        {formatDate(
                                                            `${c.mulai}T00:00:00`,
                                                        )}{' '}
                                                        –{' '}
                                                        {c.selesai
                                                            ? formatDate(
                                                                  `${c.selesai}T00:00:00`,
                                                              )
                                                            : 'sekarang'}
                                                    </span>
                                                    <span className="font-semibold tnum">
                                                        {formatRupiah(
                                                            c.tarif_bulanan,
                                                            2,
                                                        )}
                                                        /bln
                                                    </span>
                                                    <span className="text-muted-foreground">
                                                        {c.no_kontrak
                                                            ? `No. ${c.no_kontrak}`
                                                            : ''}
                                                        {c.keterangan
                                                            ? ` · ${c.keterangan}`
                                                            : ''}
                                                    </span>
                                                    <span className="ml-auto flex gap-1">
                                                        <Button
                                                            size="icon"
                                                            variant="ghost"
                                                            aria-label="Edit periode"
                                                            onClick={() =>
                                                                setDialog({
                                                                    unit: u,
                                                                    contract: c,
                                                                })
                                                            }
                                                        >
                                                            <Pencil />
                                                        </Button>
                                                        <Button
                                                            size="icon"
                                                            variant="ghost"
                                                            aria-label="Hapus periode"
                                                            className="text-danger"
                                                            onClick={() =>
                                                                setDeleting(c)
                                                            }
                                                        >
                                                            <Trash2 />
                                                        </Button>
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </section>
                            );
                        })}
                    </div>
                )}
            </div>

            <ContractDialog
                key={`${dialog?.unit.id ?? 0}-${dialog?.contract?.id ?? 'new'}-${dialog !== null}`}
                unit={dialog?.unit ?? null}
                contract={dialog?.contract ?? null}
                open={dialog !== null}
                onOpenChange={(o) => !o && setDialog(null)}
            />

            <Dialog
                open={deleting !== null}
                onOpenChange={(o) => !o && setDeleting(null)}
            >
                <DialogContent className="sm:max-w-sm">
                    <DialogHeader>
                        <DialogTitle>Hapus periode kontrak?</DialogTitle>
                        <DialogDescription>
                            Shift dalam periode ini tidak akan ditagihkan lagi.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setDeleting(null)}
                        >
                            Batal
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={() =>
                                deleting &&
                                router.delete(
                                    `/rental/contracts/${deleting.id}`,
                                    {
                                        preserveScroll: true,
                                        onFinish: () => setDeleting(null),
                                    },
                                )
                            }
                        >
                            Hapus
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
