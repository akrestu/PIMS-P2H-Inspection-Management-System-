<?php

namespace App\Http\Controllers\Rental;

use App\Http\Controllers\Controller;
use App\Models\RentalReportRegister;
use App\Models\Vendor;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class VendorController extends Controller
{
    public function index(Request $request): Response
    {
        $vendors = Vendor::query()
            ->withCount('units')
            ->when($request->search, fn ($q, $s) => $q->where('nama', 'like', "%{$s}%"))
            ->orderBy('nama')
            ->get();

        return Inertia::render('rental/vendors', [
            'vendors' => $vendors,
            'filters' => $request->only('search'),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $vendor = Vendor::create($this->validated($request));

        activity('vendor')->causedBy($request->user())->performedOn($vendor)
            ->log("Menambahkan vendor: {$vendor->nama}");

        Inertia::flash('toast', ['type' => 'success', 'message' => "Vendor {$vendor->nama} ditambahkan"]);

        return back();
    }

    public function update(Request $request, Vendor $vendor): RedirectResponse
    {
        $vendor->update($this->validated($request, $vendor));

        activity('vendor')->causedBy($request->user())->performedOn($vendor)
            ->log("Memperbarui vendor: {$vendor->nama}");

        Inertia::flash('toast', ['type' => 'success', 'message' => "Vendor {$vendor->nama} diperbarui"]);

        return back();
    }

    public function destroy(Request $request, Vendor $vendor): RedirectResponse
    {
        $count = $vendor->units()->withTrashed()->count();

        if ($count > 0) {
            return back()->withErrors([
                'vendor' => "Vendor masih terhubung ke {$count} unit. Ubah vendor unit tersebut sebelum menghapus.",
            ]);
        }

        if (RentalReportRegister::where('vendor_id', $vendor->id)->exists()) {
            return back()->withErrors([
                'vendor' => 'Vendor sudah memiliki nomor register laporan sehingga tidak bisa dihapus.',
            ]);
        }

        $nama = $vendor->nama;
        $vendor->delete();

        activity('vendor')->causedBy($request->user())->withProperties(['nama' => $nama])
            ->log("Menghapus vendor: {$nama}");

        Inertia::flash('toast', ['type' => 'success', 'message' => "Vendor {$nama} dihapus"]);

        return back();
    }

    private function validated(Request $request, ?Vendor $vendor = null): array
    {
        if ($request->filled('kode')) {
            $request->merge(['kode' => strtoupper(trim((string) $request->input('kode')))]);
        }

        $data = $request->validate([
            'nama' => ['required', 'string', 'max:255', Rule::unique('vendors', 'nama')->ignore($vendor?->id)],
            'kode' => ['nullable', 'string', 'min:2', 'max:10', 'regex:/^[A-Z0-9]+$/', Rule::unique('vendors', 'kode')->ignore($vendor?->id)],
            'pic' => ['nullable', 'string', 'max:255'],
            'no_hp' => ['nullable', 'string', 'max:30', 'regex:/^[0-9+\-\s()]*$/'],
        ], [
            'no_hp.regex' => 'No. HP hanya boleh berisi angka, spasi, +, -, dan tanda kurung.',
            'kode.regex' => 'Kode hanya boleh huruf dan angka tanpa spasi.',
        ]);

        $data['kode'] = ($data['kode'] ?? null) ?: null;

        return $data;
    }
}
