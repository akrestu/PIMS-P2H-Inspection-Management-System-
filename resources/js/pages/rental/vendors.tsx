import { Head, router, useForm, usePage } from '@inertiajs/react';
import { Building2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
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
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import type { Vendor } from '@/types/pims';

type Props = {
    vendors: Vendor[];
    filters: { search?: string };
};

function VendorDialog({
    vendor,
    open,
    onOpenChange,
}: {
    vendor: Vendor | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const form = useForm({
        nama: vendor?.nama ?? '',
        kode: vendor?.kode ?? '',
        pic: vendor?.pic ?? '',
        no_hp: vendor?.no_hp ?? '',
    });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        const opts = {
            preserveScroll: true,
            onSuccess: () => onOpenChange(false),
        };

        if (vendor) {
            form.put(`/rental/vendors/${vendor.id}`, opts);
        } else {
            form.post('/rental/vendors', opts);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>
                            {vendor ? 'Edit vendor' : 'Tambah vendor'}
                        </DialogTitle>
                        <DialogDescription>
                            Vendor penyedia unit rental (bus / LV).
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-1.5">
                        <Label htmlFor="nama">
                            Nama vendor{' '}
                            <span className="text-destructive">*</span>
                        </Label>
                        <Input
                            id="nama"
                            value={form.data.nama}
                            onChange={(e) => form.setData('nama', e.target.value)}
                            placeholder="Contoh: PT Maju Jaya Transport"
                            required
                        />
                        <InputError message={form.errors.nama} />
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="kode">Kode register</Label>
                        <Input
                            id="kode"
                            value={form.data.kode}
                            onChange={(e) =>
                                form.setData('kode', e.target.value.toUpperCase())
                            }
                            placeholder="Contoh: MJT (kosongkan = singkatan nama)"
                            maxLength={10}
                        />
                        <p className="text-xs text-muted-foreground">
                            Dipakai di nomor laporan: RTL/KODE/bulan/tahun/urut.
                        </p>
                        <InputError message={form.errors.kode} />
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="pic">PIC</Label>
                        <Input
                            id="pic"
                            value={form.data.pic}
                            onChange={(e) => form.setData('pic', e.target.value)}
                            placeholder="Nama kontak vendor"
                        />
                        <InputError message={form.errors.pic} />
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="no_hp">No. HP</Label>
                        <Input
                            id="no_hp"
                            inputMode="tel"
                            value={form.data.no_hp}
                            onChange={(e) =>
                                form.setData('no_hp', e.target.value)
                            }
                            placeholder="0812 3456 7890"
                        />
                        <InputError message={form.errors.no_hp} />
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

export default function RentalVendors({ vendors, filters }: Props) {
    const { errors } = usePage<{ errors: Record<string, string> }>().props;
    const [search, setSearch] = useState(filters.search ?? '');
    const [editing, setEditing] = useState<Vendor | null>(null);
    const [formOpen, setFormOpen] = useState(false);
    const [deleting, setDeleting] = useState<Vendor | null>(null);
    const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(
        () => () => {
            if (debounce.current) {
                clearTimeout(debounce.current);
            }
        },
        [],
    );

    const onSearch = (value: string) => {
        setSearch(value);

        if (debounce.current) {
            clearTimeout(debounce.current);
        }

        debounce.current = setTimeout(
            () =>
                router.get(
                    '/rental/vendors',
                    value ? { search: value } : {},
                    { preserveState: true, replace: true },
                ),
            350,
        );
    };

    const openForm = (vendor: Vendor | null) => {
        setEditing(vendor);
        setFormOpen(true);
    };

    const confirmDelete = () => {
        if (!deleting) {
            return;
        }

        router.delete(`/rental/vendors/${deleting.id}`, {
            preserveScroll: true,
            onFinish: () => setDeleting(null),
        });
    };

    return (
        <>
            <Head title="Vendor rental" />
            <div className="flex flex-col gap-5 px-4 pt-5 pb-8 lg:px-10 lg:pt-8">
                <PageHeader
                    title="Vendor rental"
                    description={`${vendors.length} vendor penyedia unit rental`}
                    actions={
                        <Button onClick={() => openForm(null)}>
                            <Plus /> Tambah vendor
                        </Button>
                    }
                />

                {errors.vendor && (
                    <p className="rounded-md bg-danger-soft px-4 py-3 text-sm text-danger">
                        {errors.vendor}
                    </p>
                )}

                <div className="relative max-w-sm">
                    <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={search}
                        onChange={(e) => onSearch(e.target.value)}
                        placeholder="Cari vendor…"
                        className="pl-9"
                    />
                </div>

                <div className="overflow-hidden rounded-xl bg-card shadow-sm">
                    <div className="overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow className="hover:bg-transparent">
                                    <TableHead className="pl-4">Vendor</TableHead>
                                    <TableHead>PIC</TableHead>
                                    <TableHead>No. HP</TableHead>
                                    <TableHead className="text-right">
                                        Unit
                                    </TableHead>
                                    <TableHead className="w-24 text-right">
                                        Aksi
                                    </TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {vendors.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={5}>
                                            <div className="flex flex-col items-center gap-2 py-14 text-center">
                                                <Building2 className="size-8 text-muted-foreground" />
                                                <p className="font-medium">
                                                    Belum ada vendor
                                                </p>
                                                <p className="text-sm text-muted-foreground">
                                                    Tambahkan vendor sebelum
                                                    menandai unit sebagai
                                                    rental.
                                                </p>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    vendors.map((v) => (
                                        <TableRow key={v.id}>
                                            <TableCell className="pl-4 font-semibold">
                                                {v.nama}
                                                {v.kode && (
                                                    <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                                                        {v.kode}
                                                    </span>
                                                )}
                                            </TableCell>
                                            <TableCell>{v.pic || '—'}</TableCell>
                                            <TableCell className="tnum">
                                                {v.no_hp || '—'}
                                            </TableCell>
                                            <TableCell className="text-right tnum">
                                                {v.units_count ?? 0}
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <div className="flex justify-end gap-1">
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        aria-label={`Edit ${v.nama}`}
                                                        onClick={() =>
                                                            openForm(v)
                                                        }
                                                    >
                                                        <Pencil />
                                                    </Button>
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        aria-label={`Hapus ${v.nama}`}
                                                        className="text-danger"
                                                        onClick={() =>
                                                            setDeleting(v)
                                                        }
                                                    >
                                                        <Trash2 />
                                                    </Button>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </div>
                </div>
            </div>

            <VendorDialog
                key={`${editing?.id ?? 'new'}-${formOpen}`}
                vendor={editing}
                open={formOpen}
                onOpenChange={setFormOpen}
            />

            <Dialog
                open={deleting !== null}
                onOpenChange={(o) => !o && setDeleting(null)}
            >
                <DialogContent className="sm:max-w-sm">
                    <DialogHeader>
                        <DialogTitle>Hapus vendor?</DialogTitle>
                        <DialogDescription>
                            Vendor {deleting?.nama} akan dihapus. Vendor yang
                            masih dipakai unit tidak bisa dihapus.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setDeleting(null)}
                        >
                            Batal
                        </Button>
                        <Button variant="destructive" onClick={confirmDelete}>
                            Hapus
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
