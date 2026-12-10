<?php

use App\Models\RentalContract;
use App\Models\RentalShiftLog;
use App\Models\Unit;
use App\Models\User;
use App\Models\Vendor;
use App\Support\RentalShift;
use Illuminate\Support\Carbon;
use Inertia\Testing\AssertableInertia;
use Spatie\Permission\Models\Role;

beforeEach(function () {
    foreach (['driver', 'admin', 'manager'] as $role) {
        Role::findOrCreate($role);
    }
    $this->travelTo(Carbon::parse('2026-12-10 09:00'));
    $this->admin = User::factory()->create()->assignRole('admin');
    $vendor = Vendor::create(['nama' => 'PT Maju']);

    $this->bus = Unit::create(['no_unit' => 'RMH 01', 'jenis_unit' => 'Bus', 'status' => 'active', 'ownership' => 'rental', 'vendor_id' => $vendor->id]);
    $this->lv = Unit::create(['no_unit' => 'WLV 01', 'jenis_unit' => 'Light Vehicle', 'status' => 'active', 'ownership' => 'rental', 'vendor_id' => $vendor->id]);
    // Kontrak LV berakhir sebelum tanggal uji → tidak muncul
    $this->oldLv = Unit::create(['no_unit' => 'WLV 02', 'jenis_unit' => 'Light Vehicle', 'status' => 'active', 'ownership' => 'rental', 'vendor_id' => $vendor->id]);

    RentalContract::create(['unit_id' => $this->bus->id, 'mulai' => '2026-12-01', 'tarif_bulanan' => 30000000]);
    RentalContract::create(['unit_id' => $this->lv->id, 'mulai' => '2026-12-05', 'tarif_bulanan' => 15000000]);
    RentalContract::create(['unit_id' => $this->oldLv->id, 'mulai' => '2026-11-01', 'selesai' => '2026-11-30', 'tarif_bulanan' => 15000000]);
});

function shiftPayload(array $rows, string $tanggal = '2026-12-10', string $shift = 'Shift I'): array
{
    return ['tanggal' => $tanggal, 'shift' => $shift, 'rows' => $rows];
}

test('late arrival rules per shift', function () {
    expect(RentalShift::isLate('Shift I', '05:40'))->toBeFalse()
        ->and(RentalShift::isLate('Shift I', '05:41'))->toBeTrue()
        ->and(RentalShift::isLate('Shift II', '17:40:00'))->toBeFalse()
        ->and(RentalShift::isLate('Shift II', '17:55'))->toBeTrue()
        ->and(RentalShift::isLate('Shift II', '00:30'))->toBeTrue()
        ->and(RentalShift::isLate('Shift I', null))->toBeFalse();
});

test('current shift follows PIMS shift hours', function () {
    expect(RentalShift::current(Carbon::parse('2026-12-10 07:00')))->toBe(['2026-12-10', 'Shift I'])
        ->and(RentalShift::current(Carbon::parse('2026-12-10 19:00')))->toBe(['2026-12-10', 'Shift II'])
        ->and(RentalShift::current(Carbon::parse('2026-12-11 03:00')))->toBe(['2026-12-10', 'Shift II']);
});

test('page lists only rental units with an active contract on that date', function () {
    $this->actingAs($this->admin)->get('/rental/shifts?tanggal=2026-12-10&shift=Shift%20I')
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('rental/shifts')
            ->has('units', 2)
            ->where('units.0.no_unit', 'RMH 01')
            ->where('units.1.no_unit', 'WLV 01'));

    // LV kontraknya baru mulai 5 Des
    $this->actingAs($this->admin)->get('/rental/shifts?tanggal=2026-12-03&shift=Shift%20I')
        ->assertInertia(fn (AssertableInertia $page) => $page->has('units', 1));
});

test('admin saves, updates and clears shift statuses', function () {
    $this->actingAs($this->admin)->post('/rental/shifts', shiftPayload([
        ['unit_id' => $this->bus->id, 'status' => 'ready', 'jam_datang' => '05:50'],
        ['unit_id' => $this->lv->id, 'status' => 'bd', 'keterangan' => 'Ban pecah', 'jam_datang' => '05:00'],
    ]))->assertSessionHasNoErrors();

    $bus = RentalShiftLog::where('unit_id', $this->bus->id)->sole();
    $lv = RentalShiftLog::where('unit_id', $this->lv->id)->sole();
    expect($bus->status)->toBe('ready')->and($bus->terlambat)->toBeTrue()
        ->and($lv->status)->toBe('bd')->and($lv->jam_datang)->toBeNull() // jam datang hanya untuk bus
        ->and($lv->keterangan)->toBe('Ban pecah');

    // Ubah bus → tidak datang (jam datang dihapus), kosongkan LV
    $this->actingAs($this->admin)->post('/rental/shifts', shiftPayload([
        ['unit_id' => $this->bus->id, 'status' => 'tidak_datang', 'jam_datang' => '05:50'],
        ['unit_id' => $this->lv->id, 'status' => null],
    ]))->assertSessionHasNoErrors();

    expect(RentalShiftLog::count())->toBe(1)
        ->and($bus->fresh()->status)->toBe('tidak_datang')
        ->and($bus->fresh()->jam_datang)->toBeNull();
});

test('bus ready needs arrival time and only buses can be absent', function () {
    $this->actingAs($this->admin)->post('/rental/shifts', shiftPayload([
        ['unit_id' => $this->bus->id, 'status' => 'ready'],
        ['unit_id' => $this->lv->id, 'status' => 'tidak_datang'],
    ]))->assertSessionHasErrors(['rows.0.jam_datang', 'rows.1.status']);

    expect(RentalShiftLog::count())->toBe(0);
});

test('future dates and asset units are rejected', function () {
    $asset = Unit::create(['no_unit' => 'LV 9', 'jenis_unit' => 'Light Vehicle', 'status' => 'active']);

    $this->actingAs($this->admin)
        ->post('/rental/shifts', shiftPayload([['unit_id' => $this->lv->id, 'status' => 'ready']], '2026-12-11'))
        ->assertSessionHasErrors('tanggal');

    $this->actingAs($this->admin)
        ->post('/rental/shifts', shiftPayload([['unit_id' => $asset->id, 'status' => 'ready']]))
        ->assertSessionHasErrors('rows.0.status');
});

test('month progress counts required and filled shifts', function () {
    RentalShiftLog::create(['unit_id' => $this->bus->id, 'tanggal' => '2026-12-05', 'shift' => 'Shift I', 'status' => 'ready', 'jam_datang' => '05:30']);

    $this->actingAs($this->admin)->get('/rental/shifts?tanggal=2026-12-05&shift=Shift%20I')
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->has('month', 20) // 1–10 Des × 2 shift
            ->where('month.0', ['tanggal' => '2026-12-01', 'shift' => 'Shift I', 'wajib' => 1, 'terisi' => 0])
            ->where('month.8', ['tanggal' => '2026-12-05', 'shift' => 'Shift I', 'wajib' => 2, 'terisi' => 1]));
});
