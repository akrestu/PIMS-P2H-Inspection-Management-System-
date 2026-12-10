<?php

use App\Models\RentalContract;
use App\Models\RentalShiftLog;
use App\Models\Unit;
use App\Models\User;
use App\Models\Vendor;
use App\Models\VendorInvoice;
use App\Support\RentalInvoice;
use Illuminate\Support\Carbon;
use Inertia\Testing\AssertableInertia;
use Spatie\Permission\Models\Role;

beforeEach(function () {
    foreach (['driver', 'admin', 'manager'] as $role) {
        Role::findOrCreate($role);
    }
    $this->travelTo(Carbon::parse('2026-12-10 09:00'));
    $this->admin = User::factory()->create()->assignRole('admin');
    $this->vendor = Vendor::create(['nama' => 'PT Maju']);
    $this->bus = Unit::create(['no_unit' => 'RMH 01', 'jenis_unit' => 'Bus', 'status' => 'active', 'ownership' => 'rental', 'vendor_id' => $this->vendor->id]);
});

/** Isi semua shift bulan November (30 hari = 60 shift) sebagai Ready. */
function fillNovember(Unit $unit, array $override = []): void
{
    for ($d = 1; $d <= 30; $d++) {
        foreach (['Shift I', 'Shift II'] as $shift) {
            $tanggal = sprintf('2026-11-%02d', $d);
            RentalShiftLog::create([
                'unit_id' => $unit->id, 'tanggal' => $tanggal, 'shift' => $shift,
                'status' => $override["{$tanggal}|{$shift}"] ?? 'ready',
                'jam_datang' => '05:30',
            ]);
        }
    }
}

test('full month ready bills the monthly rate', function () {
    RentalContract::create(['unit_id' => $this->bus->id, 'mulai' => '2026-01-01', 'tarif_bulanan' => 30000000]);
    fillNovember($this->bus);

    $rekap = RentalInvoice::forMonth('2026-11');
    $row = $rekap['vendors'][0]['units'][0];

    expect($rekap['shift_per_bulan'])->toBe(60)
        ->and($row['shift_kontrak'])->toBe(60)
        ->and($row['ready'])->toBe(60)
        ->and($row['tagihan'])->toBe(30000000.0)
        ->and($rekap['total']['tagihan'])->toEqual(30000000);
});

test('BD and absent shifts are prorated per shift', function () {
    RentalContract::create(['unit_id' => $this->bus->id, 'mulai' => '2026-01-01', 'tarif_bulanan' => 30000000]);
    fillNovember($this->bus, [
        '2026-11-03|Shift I' => 'bd',
        '2026-11-03|Shift II' => 'bd',
        '2026-11-04|Shift I' => 'tidak_datang',
    ]);

    $row = RentalInvoice::forMonth('2026-11')['vendors'][0]['units'][0];

    // 30.000.000 / 60 = 500.000 per shift; 3 shift dipotong
    expect($row['bd'])->toBe(2)
        ->and($row['tidak_datang'])->toBe(1)
        ->and($row['potongan'])->toBe(1500000.0)
        ->and($row['tagihan'])->toBe(28500000.0);
});

test('contract starting mid-month and a rate change are billed per shift', function () {
    // Mulai 16 Nov (15 hari), tarif naik mulai 26 Nov
    RentalContract::create(['unit_id' => $this->bus->id, 'mulai' => '2026-11-16', 'selesai' => '2026-11-25', 'tarif_bulanan' => 30000000]);
    RentalContract::create(['unit_id' => $this->bus->id, 'mulai' => '2026-11-26', 'tarif_bulanan' => 36000000]);
    fillNovember($this->bus);

    $row = RentalInvoice::forMonth('2026-11')['vendors'][0]['units'][0];

    // 10 hari × 2 × 500.000 + 5 hari × 2 × 600.000
    expect($row['shift_kontrak'])->toBe(30)
        ->and($row['tagihan'])->toBe(16000000.0)
        ->and($row['tarif_bulanan'])->toBe([30000000.0, 36000000.0]);
});

test('unfilled shifts are not billed and are flagged', function () {
    RentalContract::create(['unit_id' => $this->bus->id, 'mulai' => '2026-01-01', 'tarif_bulanan' => 31000000]);
    RentalShiftLog::create(['unit_id' => $this->bus->id, 'tanggal' => '2026-12-01', 'shift' => 'Shift I', 'status' => 'ready', 'jam_datang' => '05:50', 'unit_pengganti' => 'RMH 09']);

    $row = RentalInvoice::forMonth('2026-12')['vendors'][0]['units'][0];

    // Desember 31 hari = 62 shift → 500.000 per shift
    expect($row['shift_kontrak'])->toBe(62)
        ->and($row['ready'])->toBe(1)
        ->and($row['belum_diisi'])->toBe(61)
        ->and($row['tagihan'])->toBe(500000.0)
        ->and($row['pengganti'])->toBe(1)
        ->and($row['terlambat'])->toBe(1);
});

test('total is rounded to rupiah only at the end', function () {
    // 10.000.000 / 60 = 166.666,67 per shift
    RentalContract::create(['unit_id' => $this->bus->id, 'mulai' => '2026-01-01', 'tarif_bulanan' => 10000000]);
    RentalShiftLog::create(['unit_id' => $this->bus->id, 'tanggal' => '2026-11-01', 'shift' => 'Shift I', 'status' => 'ready', 'jam_datang' => '05:00']);

    $rekap = RentalInvoice::forMonth('2026-11');

    expect($rekap['vendors'][0]['units'][0]['tagihan'])->toBe(166666.67)
        ->and($rekap['total']['tagihan'])->toEqual(166667);
});

test('vendor invoice is saved and compared to PIMS total', function () {
    RentalContract::create(['unit_id' => $this->bus->id, 'mulai' => '2026-01-01', 'tarif_bulanan' => 30000000]);
    fillNovember($this->bus);

    $this->actingAs($this->admin)->post('/rental/invoices/vendor', [
        'vendor_id' => $this->vendor->id, 'periode' => '2026-11', 'no_invoice' => 'INV-11', 'nominal' => 30500000,
    ])->assertSessionHasNoErrors();

    $this->actingAs($this->admin)->get('/rental/invoices?bulan=2026-11')
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('rental/invoices')
            ->where('rekap.vendors.0.invoice.no_invoice', 'INV-11')
            ->where('rekap.vendors.0.invoice.selisih', 500000));

    // Nominal kosong → tagihan vendor dihapus
    $this->actingAs($this->admin)->post('/rental/invoices/vendor', [
        'vendor_id' => $this->vendor->id, 'periode' => '2026-11', 'nominal' => null,
    ])->assertSessionHasNoErrors();
    expect(VendorInvoice::count())->toBe(0);
});

test('invoice recap is admin only', function () {
    $manager = User::factory()->create()->assignRole('manager');

    $this->actingAs($manager)->get('/rental/invoices')->assertForbidden();
});
