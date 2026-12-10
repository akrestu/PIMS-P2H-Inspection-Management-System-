<?php

namespace App\Http\Controllers;

use App\Exports\UnitsExport;
use App\Exports\UnitsImportTemplateExport;
use App\Http\Controllers\Concerns\SortsTable;
use App\Http\Requests\StoreUnitRequest;
use App\Imports\UnitsImport;
use App\Models\P2hFinding;
use App\Models\P2hSession;
use App\Models\P2hUserEntry;
use App\Models\Site;
use App\Models\Unit;
use App\Models\Vendor;
use App\Support\P2hFileStorage;
use App\Support\UnitStatus;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Maatwebsite\Excel\Facades\Excel;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class UnitController extends Controller
{
    use SortsTable;

    public function index(Request $request): Response
    {
        $query = Unit::query()
            ->with(['site:id,name', 'downtimeLogs' => function ($q) {
                $q->whereNull('jam_selesai')
                    ->latest('jam_mulai')
                    ->select(['id', 'unit_id', 'tipe', 'jam_mulai', 'keterangan']);
            }])
            ->when($request->search, fn ($q) => $q->where('no_unit', 'like', "%{$request->search}%"))
            ->when($request->jenis_unit, fn ($q) => $q->where('jenis_unit', $request->jenis_unit))
            ->when($request->status, fn ($q) => $q->where('status', $request->status))
            ->when(in_array($request->ownership, ['asset', 'rental'], true), fn ($q) => $q->where('ownership', $request->ownership))
            ->with('vendor:id,nama');

        $sort = $this->applySort($query, $request, [
            'no_unit' => 'no_unit',
            'jenis_unit' => 'jenis_unit',
            'no_lambung' => 'no_lambung',
            'department' => 'department',
            'site' => fn ($q, $dir) => $q->orderBy(
                Site::select('name')->whereColumn('sites.id', 'units.site_id'),
                $dir,
            ),
            'status' => 'status',
        ], 'no_unit');

        $units = $query->paginate(15)->withQueryString();

        return Inertia::render('units/index', [
            // Tab Aktif · n / Sampah · n (MasterUnit-Desktop.png)
            'tabCounts' => ['aktif' => Unit::count(), 'sampah' => Unit::onlyTrashed()->count()],
            'units' => $units,
            'filters' => $request->only(['search', 'jenis_unit', 'status', 'ownership', 'sort', 'dir']),
            'sort' => $sort,
            'sites' => Site::active()->orderBy('name')->get(['id', 'name']),
            // Kepemilikan/vendor hanya diatur admin
            'vendors' => $request->user()->hasRole('admin')
                ? Vendor::orderBy('nama')->get(['id', 'nama'])
                : null,
        ]);
    }

    /** Admin/manager memperbarui status operasional unit (Ready / BD / PM / Servis Berkala). */
    public function updateStatus(Request $request, Unit $unit): RedirectResponse
    {
        $data = $request->validate([
            'status' => ['required', Rule::in([UnitStatus::READY, ...UnitStatus::DOWN_TYPES])],
            'waktu' => ['nullable', 'date', 'before_or_equal:now'],
            'keterangan' => ['nullable', 'string', 'max:500'],
        ]);

        DB::transaction(function () use ($data, $unit, $request) {
            Unit::whereKey($unit->id)->lockForUpdate()->firstOrFail();
            UnitStatus::setByAdmin(
                $unit,
                $data['status'],
                isset($data['waktu']) ? Carbon::parse($data['waktu']) : now(),
                $request->user()->id,
                $data['keterangan'] ?? null,
            );
        });

        activity('unit')
            ->causedBy($request->user())
            ->performedOn($unit)
            ->log("Mengubah status unit {$unit->no_unit} menjadi {$data['status']}");

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Status {$unit->no_unit}: {$data['status']}",
        ]);

        return back();
    }

    public function create(): Response
    {
        return Inertia::render('units/form');
    }

    public function store(StoreUnitRequest $request): RedirectResponse
    {
        $unit = Unit::create($request->unitData());

        activity('unit')
            ->causedBy(auth()->user())
            ->performedOn($unit)
            ->log("Menambahkan unit: {$unit->no_unit} ({$unit->jenis_unit})");

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Unit berhasil ditambahkan',
            'description' => "Unit {$unit->no_unit} ({$unit->jenis_unit}) telah terdaftar dalam sistem.",
        ]);

        return redirect()->route('units.index');
    }

    public function edit(Unit $unit): Response
    {
        return Inertia::render('units/form', ['unit' => $unit]);
    }

    public function update(StoreUnitRequest $request, Unit $unit): RedirectResponse
    {
        $unit->update($request->unitData());

        activity('unit')
            ->causedBy(auth()->user())
            ->performedOn($unit)
            ->log("Memperbarui unit: {$unit->no_unit}");

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Unit berhasil diperbarui',
            'description' => "Data unit {$unit->no_unit} telah disimpan.",
        ]);

        return redirect()->route('units.index');
    }

    public function destroy(Unit $unit): RedirectResponse
    {
        $noUnit = $unit->no_unit;

        activity('unit')
            ->causedBy(auth()->user())
            ->withProperties(['no_unit' => $noUnit, 'jenis_unit' => $unit->jenis_unit])
            ->log("Menghapus unit: {$noUnit}");

        $unit->delete();

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Unit berhasil dihapus',
            'description' => "Unit {$noUnit} telah dipindahkan ke sampah dan dapat dipulihkan kembali.",
        ]);

        return redirect()->route('units.index');
    }

    public function destroyBatch(Request $request): RedirectResponse
    {
        $request->validate([
            'ids' => 'required|array|min:1',
            'ids.*' => 'integer|exists:units,id',
        ]);

        $units = Unit::whereIn('id', $request->ids)->get();
        $deleted = $units->count();

        foreach ($units as $unit) {
            activity('unit')
                ->causedBy(auth()->user())
                ->withProperties(['no_unit' => $unit->no_unit, 'jenis_unit' => $unit->jenis_unit])
                ->log("Menghapus unit (batch): {$unit->no_unit}");

            $unit->delete();
        }

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "{$deleted} unit berhasil dihapus",
            'description' => 'Unit yang dipilih telah dipindahkan ke sampah dan dapat dipulihkan kembali.',
        ]);

        return redirect()->route('units.index');
    }

    public function trashed(Request $request): Response
    {
        $query = Unit::onlyTrashed()
            ->with('site:id,name')
            ->when($request->search, fn ($q) => $q->where('no_unit', 'like', "%{$request->search}%"));

        $sort = $this->applySort($query, $request, [
            'no_unit' => 'no_unit',
            'jenis_unit' => 'jenis_unit',
            'no_lambung' => 'no_lambung',
            'department' => 'department',
            'deleted_at' => 'deleted_at',
        ], 'no_unit');

        $units = $query->paginate(15)->withQueryString();

        return Inertia::render('units/trashed', [
            // Tab Aktif · n / Sampah · n (MasterUnit-Desktop.png)
            'tabCounts' => ['aktif' => Unit::count(), 'sampah' => Unit::onlyTrashed()->count()],
            'units' => $units,
            'filters' => $request->only(['search', 'sort', 'dir']),
            'sort' => $sort,
        ]);
    }

    public function restore(int $id): RedirectResponse
    {
        $unit = Unit::onlyTrashed()->findOrFail($id);
        $noUnit = $unit->no_unit;

        $unit->restore();

        activity('unit')
            ->causedBy(auth()->user())
            ->performedOn($unit)
            ->log("Memulihkan unit: {$noUnit}");

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Unit berhasil dipulihkan',
            'description' => "Unit {$noUnit} telah dikembalikan ke daftar unit aktif.",
        ]);

        return redirect()->route('units.trashed');
    }

    public function forceDestroy(int $id): RedirectResponse
    {
        $unit = Unit::withTrashed()->findOrFail($id);
        $noUnit = $unit->no_unit;
        $sessionCount = $this->purge($unit);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Unit dihapus permanen',
            'description' => "Unit {$noUnit} beserta {$sessionCount} P2H terkait telah dihapus permanen dari sistem.",
        ]);

        return redirect()->route('units.trashed');
    }

    /** Pulihkan beberapa unit dari sampah sekaligus. */
    public function restoreBatch(Request $request): RedirectResponse
    {
        $units = Unit::onlyTrashed()->whereIn('id', $this->batchIds($request))->get();

        foreach ($units as $unit) {
            $unit->restore();

            activity('unit')
                ->causedBy($request->user())
                ->performedOn($unit)
                ->log("Memulihkan unit (batch): {$unit->no_unit}");
        }

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "{$units->count()} unit berhasil dipulihkan",
            'description' => 'Unit yang dipilih telah dikembalikan ke daftar unit aktif.',
        ]);

        return redirect()->route('units.trashed');
    }

    /** Hapus permanen beberapa unit di sampah beserta riwayat P2H-nya. */
    public function forceDestroyBatch(Request $request): RedirectResponse
    {
        $units = Unit::onlyTrashed()->whereIn('id', $this->batchIds($request))->get();
        $sessionCount = $units->sum(fn (Unit $unit) => $this->purge($unit));

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "{$units->count()} unit dihapus permanen",
            'description' => "Beserta {$sessionCount} P2H terkait telah dihapus permanen dari sistem.",
        ]);

        return redirect()->route('units.trashed');
    }

    /** @return list<int> */
    private function batchIds(Request $request): array
    {
        return $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:100'],
            'ids.*' => ['integer'],
        ])['ids'];
    }

    /**
     * Hapus permanen satu unit beserta seluruh P2H, temuan, dan file terkait.
     *
     * @return int jumlah sesi P2H yang ikut terhapus
     */
    private function purge(Unit $unit): int
    {
        $noUnit = $unit->no_unit;

        $sessionIds = P2hSession::withTrashed()->where('unit_id', $unit->id)->pluck('id');
        $filesToDelete = P2hUserEntry::withTrashed()
            ->with('attachments:id,p2h_user_entry_id,path')
            ->whereIn('p2h_session_id', $sessionIds)
            ->get()
            ->flatMap(fn (P2hUserEntry $entry) => collect([
                $entry->paraf_url,
                $entry->approver_signature_url,
                ...$entry->attachments->pluck('path'),
            ]))
            ->concat(P2hFinding::where('unit_id', $unit->id)->whereNotNull('foto_penutupan')->pluck('foto_penutupan'))
            ->filter()
            ->unique()
            ->values()
            ->all();

        $sessionCount = DB::transaction(function () use ($unit) {
            $sessions = P2hSession::withTrashed()->where('unit_id', $unit->id)->get();

            foreach ($sessions as $session) {
                $session->forceDelete();
            }

            $unit->forceDelete();

            return $sessions->count();
        });

        try {
            P2hFileStorage::delete($filesToDelete);
        } catch (\Throwable $exception) {
            Log::warning('File P2H gagal dibersihkan setelah unit dihapus permanen.', [
                'unit_id' => $unit->id,
                'paths' => $filesToDelete,
                'error' => $exception->getMessage(),
            ]);
        }

        activity('unit')
            ->causedBy(auth()->user())
            ->withProperties(['no_unit' => $noUnit, 'p2h_sessions_deleted' => $sessionCount])
            ->log("Menghapus permanen unit: {$noUnit} (beserta {$sessionCount} P2H terkait)");

        return $sessionCount;
    }

    public function export(): BinaryFileResponse
    {
        $units = Unit::with('site:id,name')->latest()->get();

        return Excel::download(new UnitsExport($units), 'units_'.now()->format('Ymd_His').'.xlsx');
    }

    public function importTemplate(): BinaryFileResponse
    {
        return Excel::download(new UnitsImportTemplateExport, 'template_import_units.xlsx');
    }

    public function import(Request $request): RedirectResponse
    {
        $request->validate([
            'file' => 'required|file|mimes:xlsx,xls,csv|max:2048',
        ]);

        $import = new UnitsImport;
        Excel::import($import, $request->file('file'));

        $success = $import->successCount();
        $updated = $import->updateCount();
        $errors = $import->rowErrors();

        $parts = [];
        if ($success > 0) {
            $parts[] = "{$success} unit baru ditambahkan";
        }
        if ($updated > 0) {
            $parts[] = "{$updated} unit diperbarui";
        }
        $summary = implode(', ', $parts) ?: '0 perubahan';

        if (count($errors) > 0) {
            session()->flash('import_errors', $errors);
            Inertia::flash('toast', [
                'type' => 'warning',
                'message' => "Import selesai: {$summary}, ".count($errors).' baris gagal.',
                'description' => implode(' | ', array_slice($errors, 0, 5)).(count($errors) > 5 ? ' (+'.(count($errors) - 5).' lainnya)' : ''),
            ]);
        } else {
            Inertia::flash('toast', [
                'type' => 'success',
                'message' => 'Import berhasil',
                'description' => $summary.'.',
            ]);
        }

        return redirect()->route('units.index');
    }
}
