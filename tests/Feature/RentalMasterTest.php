<?php

use App\Models\RentalContract;
use App\Models\Unit;
use App\Models\User;
use App\Models\Vendor;
use Spatie\Permission\Models\Role;

beforeEach(function () {
    foreach (['driver', 'admin', 'manager'] as $role) {
        Role::findOrCreate($role);
    }
    $this->admin = User::factory()->create()->assignRole('admin');
    $this->manager = User::factory()->create()->assignRole('manager');
});

function rentalUnit(Vendor $vendor, string $no = 'WLV 001'): Unit
{
    return Unit::create([
        'no_unit' => $no, 'jenis_unit' => 'Light Vehicle', 'status' => 'active',
        'ownership' => 'rental', 'vendor_id' => $vendor->id,
    ]);
}

test('rental pages are admin only', function () {
    $this->actingAs($this->manager)->get('/rental/vendors')->assertForbidden();
    $this->actingAs($this->manager)->get('/rental/contracts')->assertForbidden();
    $this->actingAs($this->admin)->get('/rental/vendors')->assertOk();
    $this->actingAs($this->admin)->get('/rental/contracts')->assertOk();
});

test('admin manages vendors and cannot delete a vendor still used by units', function () {
    $this->actingAs($this->admin)
        ->post('/rental/vendors', ['nama' => 'PT Maju', 'pic' => 'Budi', 'no_hp' => '0812 3456'])
        ->assertSessionHasNoErrors();
    $vendor = Vendor::sole();

    rentalUnit($vendor);

    $this->actingAs($this->admin)->delete("/rental/vendors/{$vendor->id}")->assertSessionHasErrors('vendor');
    expect(Vendor::count())->toBe(1);
});

test('rental unit requires a vendor and asset clears it', function () {
    $vendor = Vendor::create(['nama' => 'PT Maju']);
    $base = ['no_unit' => 'RMH 01', 'jenis_unit' => 'Bus', 'status' => 'active'];

    $this->actingAs($this->admin)
        ->post('/units', $base + ['ownership' => 'rental'])
        ->assertSessionHasErrors('vendor_id');

    $this->actingAs($this->admin)
        ->post('/units', $base + ['ownership' => 'rental', 'vendor_id' => $vendor->id])
        ->assertSessionHasNoErrors();
    $unit = Unit::sole();
    expect($unit->ownership)->toBe('rental')->and($unit->vendor_id)->toBe($vendor->id);

    $this->actingAs($this->admin)
        ->put("/units/{$unit->id}", $base + ['ownership' => 'asset', 'vendor_id' => $vendor->id])
        ->assertSessionHasNoErrors();
    expect($unit->fresh()->ownership)->toBe('asset')->and($unit->fresh()->vendor_id)->toBeNull();
});

test('manager editing a unit cannot change ownership or vendor', function () {
    $vendor = Vendor::create(['nama' => 'PT Maju']);
    $unit = rentalUnit($vendor);

    $this->actingAs($this->manager)
        ->put("/units/{$unit->id}", [
            'no_unit' => 'WLV 001', 'jenis_unit' => 'Light Vehicle', 'status' => 'active', 'ownership' => 'asset',
        ])
        ->assertSessionHasNoErrors();

    expect($unit->fresh()->ownership)->toBe('rental')->and($unit->fresh()->vendor_id)->toBe($vendor->id);
});

test('contract periods for a unit cannot overlap', function () {
    $unit = rentalUnit(Vendor::create(['nama' => 'PT Maju']));
    $post = fn (array $data) => $this->actingAs($this->admin)->post('/rental/contracts', $data + ['unit_id' => $unit->id]);

    $post(['mulai' => '2026-01-01', 'selesai' => '2026-06-30', 'tarif_bulanan' => 15000000])->assertSessionHasNoErrors();
    $post(['mulai' => '2026-06-01', 'tarif_bulanan' => 16000000])->assertSessionHasErrors('mulai');
    $post(['mulai' => '2026-07-01', 'tarif_bulanan' => 16000000])->assertSessionHasNoErrors();
    // Periode terbuka (tanpa tanggal selesai) memblokir periode setelahnya
    $post(['mulai' => '2027-01-01', 'tarif_bulanan' => 17000000])->assertSessionHasErrors('mulai');

    expect(RentalContract::count())->toBe(2);

    // Mengubah periode sendiri tidak dianggap tumpang tindih
    $first = RentalContract::orderBy('mulai')->first();
    $this->actingAs($this->admin)
        ->put("/rental/contracts/{$first->id}", [
            'unit_id' => $unit->id, 'mulai' => '2026-01-01', 'selesai' => '2026-06-30', 'tarif_bulanan' => 15500000,
        ])
        ->assertSessionHasNoErrors();
    expect($first->fresh()->tarif_bulanan)->toBe('15500000.00');
});

test('contracts can only be added to rental units', function () {
    $asset = Unit::create(['no_unit' => 'LV 9', 'jenis_unit' => 'Light Vehicle', 'status' => 'active']);

    $this->actingAs($this->admin)
        ->post('/rental/contracts', ['unit_id' => $asset->id, 'mulai' => '2026-01-01', 'tarif_bulanan' => 1])
        ->assertSessionHasErrors('unit_id');
});
