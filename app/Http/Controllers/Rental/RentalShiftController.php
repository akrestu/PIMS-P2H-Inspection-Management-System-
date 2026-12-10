<?php

namespace App\Http\Controllers\Rental;

use App\Http\Controllers\Controller;
use App\Models\RentalContract;
use App\Models\RentalShiftLog;
use App\Models\Unit;
use App\Support\RentalShift;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Input manual status unit rental per shift (Ready / BD / Tidak datang)
 * beserta jam kedatangan bus.
 */
class RentalShiftController extends Controller
{
    public function index(Request $request): Response
    {
        [$defaultDate, $defaultShift] = RentalShift::current(now());

        $data = $request->validate([
            'tanggal' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
            'shift' => ['nullable', Rule::in(RentalShift::SHIFTS)],
        ]);
        $tanggal = $data['tanggal'] ?? $defaultDate;
        $shift = $data['shift'] ?? $defaultShift;

        $units = $this->unitsOn($tanggal)
            ->with([
                'vendor:id,nama',
                'rentalShiftLogs' => fn ($q) => $q->whereDate('tanggal', $tanggal)->where('shift', $shift),
            ])
            ->get(['id', 'no_unit', 'jenis_unit', 'no_lambung', 'vendor_id'])
            ->map(fn (Unit $u) => [
                'id' => $u->id,
                'no_unit' => $u->no_unit,
                'jenis_unit' => $u->jenis_unit,
                'no_lambung' => $u->no_lambung,
                'vendor' => $u->vendor?->nama,
                'log' => $u->rentalShiftLogs->first(),
            ]);

        return Inertia::render('rental/shifts', [
            'tanggal' => $tanggal,
            'shift' => $shift,
            'today' => now()->toDateString(),
            'units' => $units,
            'batas' => RentalShift::BATAS_DATANG,
            'month' => $this->monthProgress(Carbon::parse($tanggal)),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'tanggal' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            'shift' => ['required', Rule::in(RentalShift::SHIFTS)],
            'rows' => ['required', 'array', 'max:500'],
            'rows.*.unit_id' => ['required', 'integer', 'distinct'],
            'rows.*.status' => ['nullable', Rule::in(RentalShift::STATUSES)],
            'rows.*.jam_datang' => ['nullable', 'date_format:H:i'],
            'rows.*.unit_pengganti' => ['nullable', 'string', 'max:100'],
            'rows.*.keterangan' => ['nullable', 'string', 'max:500'],
        ], ['tanggal.before_or_equal' => 'Status shift tidak bisa diisi untuk tanggal yang akan datang.']);

        $units = Unit::rental()
            ->whereIn('id', collect($data['rows'])->pluck('unit_id'))
            ->get(['id', 'no_unit', 'jenis_unit'])
            ->keyBy('id');

        $errors = [];

        foreach ($data['rows'] as $i => $row) {
            $unit = $units->get($row['unit_id']);

            if (! $unit) {
                $errors["rows.{$i}.status"] = 'Unit bukan unit rental.';

                continue;
            }

            $isBus = $unit->jenis_unit === 'Bus';

            if (($row['status'] ?? null) === RentalShift::TIDAK_DATANG && ! $isBus) {
                $errors["rows.{$i}.status"] = "{$unit->no_unit}: status Tidak datang hanya untuk bus.";
            }

            if ($isBus && ($row['status'] ?? null) === RentalShift::READY && empty($row['jam_datang'])) {
                $errors["rows.{$i}.jam_datang"] = "{$unit->no_unit}: jam datang bus wajib diisi.";
            }
        }

        if ($errors) {
            throw ValidationException::withMessages($errors);
        }

        $userId = $request->user()->id;
        $saved = 0;
        $cleared = 0;

        DB::transaction(function () use ($data, $units, $userId, &$saved, &$cleared) {
            foreach ($data['rows'] as $row) {
                $unit = $units->get($row['unit_id']);
                $key = ['unit_id' => $unit->id, 'tanggal' => $data['tanggal'], 'shift' => $data['shift']];
                $existing = RentalShiftLog::where('unit_id', $unit->id)
                    ->whereDate('tanggal', $data['tanggal'])
                    ->where('shift', $data['shift'])
                    ->first();

                if (empty($row['status'])) {
                    if ($existing) {
                        $existing->delete();
                        $cleared++;
                    }

                    continue;
                }

                $isBus = $unit->jenis_unit === 'Bus';
                $values = [
                    'status' => $row['status'],
                    'jam_datang' => $isBus && $row['status'] !== RentalShift::TIDAK_DATANG
                        ? ($row['jam_datang'] ?? null)
                        : null,
                    'unit_pengganti' => $row['status'] === RentalShift::READY ? ($row['unit_pengganti'] ?? null) : null,
                    'keterangan' => $row['keterangan'] ?? null,
                    'updated_by' => $userId,
                ];

                if ($existing) {
                    $existing->update($values);
                } else {
                    RentalShiftLog::create($key + $values + ['created_by' => $userId]);
                }

                $saved++;
            }
        });

        activity('rental')->causedBy($request->user())
            ->withProperties(['tanggal' => $data['tanggal'], 'shift' => $data['shift'], 'saved' => $saved, 'cleared' => $cleared])
            ->log("Mengisi status shift rental {$data['tanggal']} {$data['shift']}");

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Status {$data['shift']} disimpan",
            'description' => "{$saved} unit tersimpan".($cleared ? ", {$cleared} dikosongkan" : '').'.',
        ]);

        return back();
    }

    /** Unit rental yang kontraknya aktif pada tanggal tersebut, atau sudah punya catatan di tanggal itu. */
    private function unitsOn(string $tanggal)
    {
        return Unit::rental()
            ->where(fn ($q) => $q
                ->whereHas('rentalContracts', fn ($c) => $c->overlapping($tanggal, $tanggal))
                ->orWhereHas('rentalShiftLogs', fn ($l) => $l->whereDate('tanggal', $tanggal)))
            ->orderBy('jenis_unit')
            ->orderBy('no_unit');
    }

    /**
     * Kelengkapan isian per tanggal & shift dalam satu bulan, sampai hari ini.
     *
     * @return list<array{tanggal: string, shift: string, wajib: int, terisi: int}>
     */
    private function monthProgress(Carbon $date): array
    {
        $start = $date->copy()->startOfMonth();
        $end = $date->copy()->endOfMonth()->min(now()->startOfDay());

        if ($end->lessThan($start)) {
            return [];
        }

        $contracts = RentalContract::query()
            ->whereHas('unit', fn ($q) => $q->rental())
            ->overlapping($start->toDateString(), $end->toDateString())
            ->get(['unit_id', 'mulai', 'selesai']);

        $filled = RentalShiftLog::query()
            ->whereBetween('tanggal', [$start->toDateString(), $end->toDateString()])
            ->select('tanggal', 'shift', DB::raw('count(*) as n'))
            ->groupBy('tanggal', 'shift')
            ->get()
            ->mapWithKeys(fn ($r) => [Carbon::parse($r->tanggal)->toDateString().'|'.$r->shift => (int) $r->n]);

        $out = [];

        for ($d = $start->copy(); $d->lessThanOrEqualTo($end); $d->addDay()) {
            $day = $d->toDateString();
            $wajib = $contracts
                ->filter(fn ($c) => $c->mulai->toDateString() <= $day && ($c->selesai === null || $c->selesai->toDateString() >= $day))
                ->pluck('unit_id')
                ->unique()
                ->count();

            foreach (RentalShift::SHIFTS as $shift) {
                $out[] = [
                    'tanggal' => $day,
                    'shift' => $shift,
                    'wajib' => $wajib,
                    'terisi' => $filled[$day.'|'.$shift] ?? 0,
                ];
            }
        }

        return $out;
    }
}
