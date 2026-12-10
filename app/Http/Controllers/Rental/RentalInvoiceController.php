<?php

namespace App\Http\Controllers\Rental;

use App\Http\Controllers\Controller;
use App\Models\VendorInvoice;
use App\Support\RentalInvoice;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** Rekap tagihan rental bulanan & pencocokan dengan tagihan vendor. */
class RentalInvoiceController extends Controller
{
    public function index(Request $request): Response
    {
        $data = $request->validate([
            'bulan' => ['nullable', 'date_format:Y-m'],
            'vendor_id' => ['nullable', 'integer'],
        ]);
        $bulan = $data['bulan'] ?? now()->format('Y-m');

        return Inertia::render('rental/invoices', [
            'rekap' => RentalInvoice::forMonth($bulan, $data['vendor_id'] ?? null),
            'vendors' => RentalInvoice::vendorOptions(),
            'filters' => ['bulan' => $bulan, 'vendor_id' => $data['vendor_id'] ?? null],
        ]);
    }

    /** Simpan (atau hapus bila nominal kosong) tagihan vendor untuk satu bulan. */
    public function saveVendorInvoice(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'vendor_id' => ['required', 'integer', 'exists:vendors,id'],
            'periode' => ['required', 'date_format:Y-m'],
            'no_invoice' => ['nullable', 'string', 'max:255'],
            'nominal' => ['nullable', 'numeric', 'min:0', 'max:9999999999999'],
            'catatan' => ['nullable', 'string', 'max:500'],
        ]);
        $key = ['vendor_id' => $data['vendor_id'], 'periode' => $data['periode']];

        if ($data['nominal'] === null) {
            VendorInvoice::where($key)->delete();
            Inertia::flash('toast', ['type' => 'success', 'message' => 'Tagihan vendor dihapus']);

            return back();
        }

        $invoice = VendorInvoice::updateOrCreate($key, [
            'no_invoice' => $data['no_invoice'] ?? null,
            'nominal' => $data['nominal'],
            'catatan' => $data['catatan'] ?? null,
            'updated_by' => $request->user()->id,
        ]);

        activity('rental')->causedBy($request->user())->performedOn($invoice)
            ->withProperties($data)
            ->log("Mencatat tagihan vendor periode {$data['periode']}");

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Tagihan vendor disimpan']);

        return back();
    }
}
