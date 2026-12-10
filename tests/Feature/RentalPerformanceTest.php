<?php

use App\Models\RentalContract;
use App\Models\RentalShiftLog;
use App\Models\Unit;
use App\Models\User;
use App\Models\Vendor;
use Illuminate\Support\Carbon;
use Inertia\Testing\AssertableInertia;
use Spatie\Permission\Models\Role;

beforeEach(function () {
    foreach (['driver', 'admin', 'manager'] as $role) {
        Role::findOrCreate($role);
    }
    $this->travelTo(Carbon::parse('2026-12-10 09:00'));
    $this->admin = User::factory()->create()->assignRole('admin');
});

test('vendor performance computes availability, punctuality and a 6 month trend', function () {
    $vendor = Vendor::create(['nama' => 'PT Maju']);
    $bus = Unit::create(['no_unit' => 'RMH 01', 'jenis_unit' => 'Bus', 'status' => 'active', 'ownership' => 'rental', 'vendor_id' => $vendor->id]);
    RentalContract::create(['unit_id' => $bus->id, 'mulai' => '2026-01-01', 'tarif_bulanan' => 30000000]);

    $log = fn (string $tgl, string $shift, string $status, ?string $jam) => RentalShiftLog::create([
        'unit_id' => $bus->id, 'tanggal' => $tgl, 'shift' => $shift, 'status' => $status, 'jam_datang' => $jam,
    ]);
    // 4 shift terisi: 3 ready (1 terlambat), 1 tidak datang
    $log('2026-11-01', 'Shift I', 'ready', '05:30');
    $log('2026-11-01', 'Shift II', 'ready', '17:50');
    $log('2026-11-02', 'Shift I', 'ready', '05:40');
    $log('2026-11-02', 'Shift II', 'tidak_datang', null);
    // Bulan sebelumnya: semua ready tepat waktu
    $log('2026-10-05', 'Shift I', 'ready', '05:00');

    $this->actingAs($this->admin)->get('/rental/performance?bulan=2026-11')
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('rental/performance')
            ->where('rows.0.ketersediaan', 75)
            ->where('rows.0.ketepatan', 66.7)
            ->where('rows.0.terlambat', 1)
            ->where('rows.0.bus', 1)
            ->has('trend', 6)
            ->where('trend.0.bulan', '2026-06')
            ->where("trend.4.ketersediaan_{$vendor->id}", 100)
            ->where("trend.5.ketepatan_{$vendor->id}", 66.7)
            ->where('vendors.0.nama', 'PT Maju'));
});

test('vendor performance is admin only', function () {
    $manager = User::factory()->create()->assignRole('manager');

    $this->actingAs($manager)->get('/rental/performance')->assertForbidden();
});
