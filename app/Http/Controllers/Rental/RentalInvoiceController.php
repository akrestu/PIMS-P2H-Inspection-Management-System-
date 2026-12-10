<?php

namespace App\Http\Controllers\Rental;

use App\Exports\RentalInvoiceExport;
use App\Http\Controllers\Controller;
use App\Models\VendorInvoice;
use App\Support\RentalInvoice;
use App\Support\RentalReport;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;
use Maatwebsite\Excel\Facades\Excel;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Response as HttpResponse;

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

    /** Laporan PDF untuk finance (A4 landscape). */
    public function pdf(Request $request): HttpResponse
    {
        [$bulan, $vendorId, $signers] = $this->reportParams($request);
        $report = RentalReport::build($bulan, $vendorId, $signers, $request->user()->id);

        return Pdf::loadView('pdf.rental_invoice_report', ['report' => $report])
            ->setPaper('a4', 'landscape')
            ->download("laporan-tagihan-rental-{$bulan}.pdf");
    }

    /** Laporan Excel: Rekap, Timesheet, Rincian. */
    public function excel(Request $request): BinaryFileResponse
    {
        [$bulan, $vendorId, $signers] = $this->reportParams($request);

        return Excel::download(
            new RentalInvoiceExport(RentalReport::build($bulan, $vendorId, $signers, $request->user()->id)),
            "laporan-tagihan-rental-{$bulan}.xlsx",
        );
    }

    /** @return array{0: string, 1: ?int, 2: array<string, ?string>} */
    private function reportParams(Request $request): array
    {
        $data = $request->validate([
            'bulan' => ['required', 'date_format:Y-m'],
            'vendor_id' => ['nullable', 'integer'],
            'ttd1_nama' => ['nullable', 'string', 'max:100'],
            'ttd1_jabatan' => ['nullable', 'string', 'max:100'],
            'ttd2_nama' => ['nullable', 'string', 'max:100'],
            'ttd2_jabatan' => ['nullable', 'string', 'max:100'],
        ]);

        activity('rental')->causedBy($request->user())
            ->withProperties($data)
            ->log("Mengunduh laporan tagihan rental {$data['bulan']}");

        return [
            $data['bulan'],
            isset($data['vendor_id']) ? (int) $data['vendor_id'] : null,
            collect($data)->only(['ttd1_nama', 'ttd1_jabatan', 'ttd2_nama', 'ttd2_jabatan'])->filter()->all(),
        ];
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
