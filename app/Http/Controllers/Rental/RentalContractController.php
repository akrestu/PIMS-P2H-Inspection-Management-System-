<?php

namespace App\Http\Controllers\Rental;

use App\Http\Controllers\Controller;
use App\Models\RentalContract;
use App\Models\Unit;
use App\Models\Vendor;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Periode kontrak & tarif bulanan unit rental. Satu unit boleh punya banyak
 * periode (perpanjangan / perubahan tarif), asalkan tidak tumpang tindih.
 */
class RentalContractController extends Controller
{
    public function index(Request $request): Response
    {
        $units = Unit::rental()
            ->with(['vendor:id,nama', 'rentalContracts'])
            ->when($request->vendor_id, fn ($q, $v) => $q->where('vendor_id', $v))
            ->when($request->search, fn ($q, $s) => $q->where('no_unit', 'like', "%{$s}%"))
            ->orderBy('no_unit')
            ->get(['id', 'no_unit', 'jenis_unit', 'no_lambung', 'status', 'vendor_id']);

        return Inertia::render('rental/contracts', [
            'units' => $units,
            'vendors' => Vendor::orderBy('nama')->get(['id', 'nama']),
            'filters' => $request->only(['search', 'vendor_id']),
            'today' => now()->toDateString(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $contract = RentalContract::create($this->validated($request));

        $this->log($request, $contract, 'Menambahkan');
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Periode kontrak ditambahkan']);

        return back();
    }

    public function update(Request $request, RentalContract $contract): RedirectResponse
    {
        $contract->update($this->validated($request, $contract));

        $this->log($request, $contract, 'Memperbarui');
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Periode kontrak diperbarui']);

        return back();
    }

    public function destroy(Request $request, RentalContract $contract): RedirectResponse
    {
        $this->log($request, $contract, 'Menghapus');
        $contract->delete();

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Periode kontrak dihapus']);

        return back();
    }

    private function validated(Request $request, ?RentalContract $contract = null): array
    {
        $data = $request->validate([
            'unit_id' => ['required', 'integer', Rule::exists('units', 'id')->where('ownership', 'rental')->whereNull('deleted_at')],
            'no_kontrak' => ['nullable', 'string', 'max:255'],
            'mulai' => ['required', 'date'],
            'selesai' => ['nullable', 'date', 'after_or_equal:mulai'],
            'tarif_bulanan' => ['required', 'numeric', 'min:0', 'max:9999999999999'],
            'keterangan' => ['nullable', 'string', 'max:500'],
        ], [
            'unit_id.exists' => 'Unit harus berstatus rental.',
            'selesai.after_or_equal' => 'Tanggal selesai tidak boleh sebelum tanggal mulai.',
        ]);

        $overlap = RentalContract::where('unit_id', $data['unit_id'])
            ->when($contract, fn ($q) => $q->whereKeyNot($contract->id))
            ->overlapping($data['mulai'], $data['selesai'] ?? null)
            ->exists();

        if ($overlap) {
            throw ValidationException::withMessages([
                'mulai' => 'Periode ini tumpang tindih dengan periode kontrak lain untuk unit yang sama.',
            ]);
        }

        return $data;
    }

    private function log(Request $request, RentalContract $contract, string $verb): void
    {
        $unit = $contract->unit;

        activity('rental')->causedBy($request->user())->performedOn($contract)
            ->withProperties($contract->only(['no_kontrak', 'mulai', 'selesai', 'tarif_bulanan']))
            ->log("{$verb} periode kontrak unit {$unit?->no_unit}");
    }
}
