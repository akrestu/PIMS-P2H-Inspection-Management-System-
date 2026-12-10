<?php

use App\Models\RentalContract;
use App\Models\RentalReportRegister;
use App\Models\Unit;
use App\Models\User;
use App\Models\Vendor;
use App\Support\RentalInvoice;
use App\Support\RentalRegister;
use Illuminate\Support\Carbon;
use Spatie\Permission\Models\Role;

beforeEach(function () {
    foreach (['driver', 'admin', 'manager'] as $role) {
        Role::findOrCreate($role);
    }
    $this->travelTo(Carbon::parse('2026-12-10 09:00'));
    $this->admin = User::factory()->create()->assignRole('admin');
    $this->vendor = Vendor::create(['nama' => 'PT Maju Jaya Transport']);
    $bus = Unit::create(['no_unit' => 'RMH 01', 'jenis_unit' => 'Bus', 'status' => 'active', 'ownership' => 'rental', 'vendor_id' => $this->vendor->id]);
    RentalContract::create(['unit_id' => $bus->id, 'mulai' => '2026-01-01', 'tarif_bulanan' => 30000000]);
});

test('vendor code falls back to initials of the name', function () {
    expect($this->vendor->kodeRegister())->toBe('MJT')
        ->and((new Vendor(['nama' => 'CV Sinar']))->kodeRegister())->toBe('SIN')
        ->and((new Vendor(['nama' => 'PT Apa', 'kode' => 'abc']))->kodeRegister())->toBe('ABC');
});

test('number format uses roman month and padded sequence', function () {
    expect(RentalRegister::format('MJT', '2026-11', 1))->toBe('RTL/MJT/XI/2026/001');
});

test('first download issues a number and re-download keeps it', function () {
    $this->actingAs($this->admin)->get('/rental/invoices/pdf?bulan=2026-11')->assertOk();
    $this->actingAs($this->admin)->get('/rental/invoices/excel?bulan=2026-11')->assertOk();

    expect(RentalReportRegister::count())->toBe(1)
        ->and(RentalReportRegister::first()->nomor)->toBe('RTL/MJT/XI/2026/001');

    $rekap = RentalInvoice::forMonth('2026-11');
    expect($rekap['vendors'][0]['register'])->toBe('RTL/MJT/XI/2026/001');
});

test('sequence runs per year across months', function () {
    $nov = RentalRegister::issue($this->vendor, '2026-11', null);
    $okt = RentalRegister::issue($this->vendor, '2026-10', null);
    $next = RentalRegister::issue($this->vendor, '2027-01', null);

    expect($nov->urut)->toBe(1)
        ->and($okt->nomor)->toBe('RTL/MJT/X/2026/002')
        ->and($next->nomor)->toBe('RTL/MJT/I/2027/001');
});

test('viewing the recap page does not issue a number', function () {
    $this->actingAs($this->admin)->get('/rental/invoices?bulan=2026-11')->assertOk();

    expect(RentalReportRegister::count())->toBe(0);
});

test('vendor code is validated, uppercased and unique', function () {
    $this->actingAs($this->admin)
        ->put("/rental/vendors/{$this->vendor->id}", ['nama' => $this->vendor->nama, 'kode' => 'mjt'])
        ->assertSessionHasNoErrors();
    expect($this->vendor->fresh()->kode)->toBe('MJT');

    $this->actingAs($this->admin)
        ->post('/rental/vendors', ['nama' => 'PT Lain', 'kode' => 'MJT'])
        ->assertSessionHasErrors('kode');
    $this->actingAs($this->admin)
        ->post('/rental/vendors', ['nama' => 'PT Lain', 'kode' => 'A B'])
        ->assertSessionHasErrors('kode');
});

test('vendor with an issued register cannot be deleted', function () {
    $vendor = Vendor::create(['nama' => 'PT Kosong']);
    RentalRegister::issue($vendor, '2026-11', null);

    $this->actingAs($this->admin)->delete("/rental/vendors/{$vendor->id}")
        ->assertSessionHasErrors('vendor');
    expect(Vendor::find($vendor->id))->not->toBeNull();
});
