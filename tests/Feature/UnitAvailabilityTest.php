<?php

use App\Models\P2hChecklistAnswer;
use App\Models\P2hInspectionItem;
use App\Models\P2hSession;
use App\Models\P2hUserEntry;
use App\Models\Unit;
use App\Models\UnitDowntimeLog;
use App\Models\User;
use App\Notifications\MissingP2hReminder;
use App\Support\DailyP2hDigest;
use App\Support\FleetAvailability;
use App\Support\P2hDigestFormatter;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Spatie\Permission\Models\Role;

beforeEach(function () {
    foreach (['driver', 'admin', 'manager'] as $role) {
        Role::findOrCreate($role);
    }
    $this->travelTo(Carbon::parse('2026-10-10 20:00'));
    $this->driver = User::factory()->create();
});

function availabilityEntry(Unit $unit, string $submittedAt, string $kondisi, string $shift = 'Shift I', ?string $approval = null): P2hUserEntry
{
    $at = Carbon::parse($submittedAt);
    $session = P2hSession::where('unit_id', $unit->id)->whereDate('tanggal', $at)->first()
        ?? P2hSession::create(['unit_id' => $unit->id, 'tanggal' => $at->toDateString(), 'status' => 'open', 'created_by' => test()->driver->id]);

    return P2hUserEntry::create([
        'p2h_session_id' => $session->id, 'user_id' => test()->driver->id, 'user_slot' => $shift === 'Shift I' ? 1 : 2,
        'shift' => $shift, 'submitted_at' => $at, 'kondisi_akhir' => $kondisi, 'approval_status' => $approval,
    ]);
}

test('a BD P2H opens a breakdown and the next Layak P2H closes it', function () {
    $unit = Unit::create(['no_unit' => 'LV-01', 'jenis_unit' => 'Light Vehicle', 'status' => 'active']);

    $bd = availabilityEntry($unit, '2026-10-08 07:00', 'BD');
    $log = UnitDowntimeLog::sole();
    expect($log->tipe)->toBe('BD')
        ->and($log->jam_mulai->toDateTimeString())->toBe('2026-10-08 07:00:00')
        ->and($log->jam_selesai)->toBeNull()
        ->and($log->opened_by_entry_id)->toBe($bd->id);

    // BD lagi saat masih breakdown tidak membuka log baru
    availabilityEntry($unit, '2026-10-08 19:00', 'BD', 'Shift II');
    expect(UnitDowntimeLog::count())->toBe(1);

    $layak = availabilityEntry($unit, '2026-10-09 07:00', 'Layak Pakai');
    expect($log->fresh()->jam_selesai->toDateTimeString())->toBe('2026-10-09 07:00:00')
        ->and($log->fresh()->closed_by_entry_id)->toBe($layak->id);

    // Entry penutup dihapus → breakdown kembali berjalan
    $layak->delete();
    expect($log->fresh()->jam_selesai)->toBeNull();
});

test('LV P2H waiting for approval only affects unit status once approved, and rejection reverts it', function () {
    $unit = Unit::create(['no_unit' => 'LV-02', 'jenis_unit' => 'Light Vehicle', 'status' => 'active']);

    $entry = availabilityEntry($unit, '2026-10-10 07:00', 'BD', approval: 'pending');
    expect(UnitDowntimeLog::count())->toBe(0);

    $entry->update(['approval_status' => 'approved']);
    expect(UnitDowntimeLog::count())->toBe(1);

    $entry->update(['approval_status' => 'rejected']);
    expect(UnitDowntimeLog::count())->toBe(0);
});

function availabilityUnit(string $noUnit, string $jenis = 'Light Vehicle'): Unit
{
    $unit = Unit::create(['no_unit' => $noUnit, 'jenis_unit' => $jenis, 'status' => 'active']);
    $unit->forceFill(['created_at' => '2026-01-01 00:00:00'])->saveQuietly();

    return $unit;
}

test('PA uses calendar hours for every active unit, minus downtime up to now', function () {
    $lv = availabilityUnit('LV-03');
    $idle = availabilityUnit('LV-04');          // tidak P2H & tidak downtime → tetap dihitung tersedia
    $bus = availabilityUnit('BUS-01', 'Bus');

    availabilityEntry($lv, '2026-10-09 07:00', 'Layak Pakai');
    availabilityEntry($lv, '2026-10-10 08:00', 'BD');   // BD berjalan 12 jam s/d 20:00
    availabilityEntry($bus, '2026-10-10 07:00', 'Layak Pakai');

    // Periode 9 Okt 00:00 – 10 Okt 20:00 (sekarang) = 44 jam per unit
    $result = FleetAvailability::build(Carbon::parse('2026-10-09'), Carbon::parse('2026-10-10'));
    $units = $result['units']->keyBy('no_unit');

    expect($units['LV-03'])
        ->calendar_hours->toBe(44.0)
        ->downtime_hours->toBe(12.0)
        ->actual_pa->toBe(72.7)
        ->current_status->toBe('bd')
        ->downtime_tipe->toBe('BD')
        ->and($units['LV-04']['actual_pa'])->toBe(100.0)
        ->and($units['BUS-01']['current_status'])->toBe('operation')
        // LV: (32 + 44) / 88
        ->and($result['summary']['pa_by_jenis']['Light Vehicle'])->toMatchArray(['pa' => 86.4, 'total' => 2, 'bd' => 1])
        ->and($result['summary']['fleet_actual_pa'])->toBe(90.9);

    // Laporan tanggal kemarin membaca status pada akhir hari itu, bukan status sekarang
    $kemarin = FleetAvailability::build(Carbon::parse('2026-10-09'), Carbon::parse('2026-10-09'));
    expect($kemarin['units']->firstWhere('no_unit', 'LV-03')['current_status'])->toBe('operation')
        ->and($kemarin['summary']['pa_by_jenis']['Light Vehicle']['pa'])->toBe(100.0);
});

test('admin sets the unit status and P2H updates it only when it happens later', function () {
    $admin = User::factory()->create()->assignRole('admin');
    $unit = availabilityUnit('LV-20');
    $status = fn () => UnitDowntimeLog::where('unit_id', $unit->id)->whereNull('jam_selesai')->value('tipe') ?? 'Ready';

    // Admin: unit masuk PM pagi ini
    $this->actingAs($admin)->patch(route('units.status', $unit), ['status' => 'PM', 'waktu' => '2026-10-09 06:00'])
        ->assertSessionHasNoErrors();
    expect($status())->toBe('PM');

    // P2H BD saat unit masih PM tidak mengubah status
    availabilityEntry($unit, '2026-10-09 07:00', 'BD');
    expect($status())->toBe('PM');

    // P2H Layak Pakai setelahnya → unit kembali Ready
    availabilityEntry($unit, '2026-10-09 19:00', 'Layak Pakai', 'Shift II');
    expect($status())->toBe('Ready');

    // Admin menyatakan BD setelah P2H → status admin yang berlaku
    $this->actingAs($admin)->patch(route('units.status', $unit), ['status' => 'BD', 'waktu' => '2026-10-10 06:00']);
    expect($status())->toBe('BD');

    // P2H Layak yang tercatat lebih awal (mis. baru di-approve) tidak menimpa keputusan admin
    availabilityEntry($unit, '2026-10-10 05:00', 'Layak Pakai');
    expect($status())->toBe('BD');

    // Waktu sebelum status berjalan dimulai ditolak
    $this->actingAs($admin)->patch(route('units.status', $unit), ['status' => 'Ready', 'waktu' => '2026-10-10 05:30'])
        ->assertSessionHasErrors('waktu');
});

test('drivers cannot change unit status', function () {
    $driver = User::factory()->create()->assignRole('driver');
    $unit = availabilityUnit('LV-21');

    $this->actingAs($driver)->patch(route('units.status', $unit), ['status' => 'BD'])->assertForbidden();
});

test('admins and managers are reminded about active units without P2H today', function () {
    Notification::fake();
    $admin = User::factory()->create()->assignRole('admin');
    $manager = User::factory()->create()->assignRole('manager');
    $done = Unit::create(['no_unit' => 'LV-10', 'jenis_unit' => 'Light Vehicle', 'status' => 'active']);
    Unit::create(['no_unit' => 'LV-11', 'jenis_unit' => 'Light Vehicle', 'status' => 'active']);
    Unit::create(['no_unit' => 'LV-12', 'jenis_unit' => 'Light Vehicle', 'status' => 'inactive']);
    availabilityEntry($done, '2026-10-10 07:00', 'Layak Pakai');

    $this->artisan('p2h:remind-missing')->assertSuccessful();

    Notification::assertSentTo([$admin, $manager], MissingP2hReminder::class,
        fn (MissingP2hReminder $n) => $n->toArray($admin)['no_unit'] === 'LV-11' && $n->toArray($admin)['jumlah'] === 1);
    Notification::assertNotSentTo($this->driver, MissingP2hReminder::class);
});

test('daily report lists units that are BD/PM/Servis separately instead of as missing P2H', function () {
    $admin = User::factory()->create()->assignRole('admin');
    $ready = availabilityUnit('LV-30');
    $bdKemarin = availabilityUnit('LV-31');      // BD dari P2H kemarin, hari ini tidak P2H
    $pm = availabilityUnit('LV-32');             // PM dari admin
    availabilityUnit('LV-33');                   // memang belum P2H

    availabilityEntry($ready, '2026-10-10 07:00', 'Layak Pakai');
    availabilityEntry($bdKemarin, '2026-10-09 07:00', 'BD');
    $this->actingAs($admin)->patch(route('units.status', $pm), ['status' => 'PM', 'waktu' => '2026-10-09 08:00']);

    $digest = DailyP2hDigest::build(Carbon::parse('2026-10-10'));
    $tanggal = '2026-10-10';

    expect(collect($digest['tidak_ready'][$tanggal])->map(fn ($u) => collect($u)->only('no_unit', 'status', 'hari')->all())->all())->toBe([
        ['no_unit' => 'LV-31', 'status' => 'BD', 'hari' => 1],
        ['no_unit' => 'LV-32', 'status' => 'PM', 'hari' => 1],
    ])->and($digest['belum_p2h'][$tanggal])->toBe(['LV-33']);

    expect(P2hDigestFormatter::toWhatsApp($digest))
        ->toContain('Sudah P2H: *1 dari 2 unit (50%)*')
        ->toContain("*2. UNIT BD / TIDAK READY (2)*\n1. *LV-31* — BD (sejak 09 Okt, 1 hari)\n")
        ->toContain('2. *LV-32* — PM (sejak 09 Okt, 1 hari)')
        ->not->toContain('Otomatis dari P2H')
        ->toContain("*3. BELUM P2H (1)*\nLV-33")
        ->toContain('- Pantau perbaikan 2 unit BD/tidak Ready; terlama LV-31 (1 hari).');
});

test('dashboard groups today fleet condition per vehicle type', function () {
    $admin = User::factory()->create()->assignRole('admin');
    availabilityEntry(availabilityUnit('LV-40'), '2026-10-10 07:00', 'Layak Pakai');
    availabilityEntry(availabilityUnit('LV-41'), '2026-10-10 07:00', 'BD');
    $pm = availabilityUnit('LV-42');
    availabilityUnit('LV-43');
    availabilityUnit('BUS-40', 'Bus');
    $this->actingAs($admin)->patch(route('units.status', $pm), ['status' => 'PM', 'waktu' => '2026-10-10 06:00']);

    $this->actingAs($admin)->get(route('dashboard'))
        ->assertInertia(fn ($page) => $page
            ->where('fleetToday.Light Vehicle', ['layak' => 1, 'temuan' => 0, 'bd' => 1, 'tidak_ready' => 1, 'belum' => 1, 'total' => 4])
            ->where('fleetToday.Bus', ['layak' => 0, 'temuan' => 0, 'bd' => 0, 'tidak_ready' => 0, 'belum' => 1, 'total' => 1]));
});

test('daily report shows downtime progress on its own line and summarizes long BD causes', function () {
    $admin = User::factory()->create()->assignRole('admin');
    $unit = availabilityUnit('LV-50');
    $entry = availabilityEntry($unit, '2026-10-08 07:00', 'BD');
    $items = ['Radio' => 'A', 'Kotak P3K' => 'A', 'Rem' => 'AA', 'Traffic cone' => 'A', 'Ganjal roda' => 'A'];
    foreach (array_keys($items) as $i => $nama) {
        P2hChecklistAnswer::create([
            'p2h_user_entry_id' => $entry->id, 'kondisi' => 'Tidak Layak', 'item_nama' => $nama,
            'item_section' => 'A', 'item_kode_bahaya' => $items[$nama], 'item_urutan' => $i + 1,
            'inspection_item_id' => P2hInspectionItem::create(['nama_item' => $nama, 'section' => 'A', 'kode_bahaya' => $items[$nama], 'urutan' => $i + 1, 'is_active' => true])->id,
        ]);
    }

    $log = UnitDowntimeLog::where('unit_id', $unit->id)->sole();
    $this->actingAs($admin)->patch(route('downtime.update', $log), [
        'unit_id' => $unit->id, 'tipe' => 'BD', 'jam_mulai' => $log->jam_mulai->format('Y-m-d H:i'),
        'keterangan' => $log->keterangan, 'progress' => 'Menunggu sparepart',
    ])->assertSessionHasNoErrors();

    expect($log->fresh()->progress_updated_at)->not->toBeNull();

    expect(P2hDigestFormatter::toWhatsApp(DailyP2hDigest::build(Carbon::parse('2026-10-10'))))
        ->toContain("1. *LV-50* — BD (sejak 08 Okt, 2 hari)\n_Temuan: Rem (AA), Radio, Kotak P3K +2 item lain_\nProgress: Menunggu sparepart");
});

test('admin can correct the start date of the ongoing status instead of it being ignored', function () {
    $admin = User::factory()->create()->assignRole('admin');
    $unit = availabilityUnit('LV-60');

    $this->actingAs($admin)->patch(route('units.status', $unit), ['status' => 'BD', 'waktu' => '2026-10-10 08:00', 'keterangan' => 'Rem'])
        ->assertSessionHasNoErrors();
    // Koreksi: BD sebenarnya mulai 2 hari sebelumnya
    $this->actingAs($admin)->patch(route('units.status', $unit), ['status' => 'BD', 'waktu' => '2026-10-08T07:30', 'keterangan' => 'Rem blong'])
        ->assertSessionHasNoErrors();

    $log = UnitDowntimeLog::where('unit_id', $unit->id)->sole();
    expect($log->jam_mulai->format('Y-m-d H:i'))->toBe('2026-10-08 07:30')
        ->and($log->keterangan)->toBe('Rem blong')
        ->and($log->jam_selesai)->toBeNull();
});

test('downtime progress status is saved, validated and exposed in the daily digest', function () {
    $admin = User::factory()->create()->assignRole('admin');
    $unit = availabilityUnit('LV-70');
    availabilityEntry($unit, '2026-10-09 07:00', 'BD');
    $log = UnitDowntimeLog::where('unit_id', $unit->id)->sole();
    $payload = ['unit_id' => $unit->id, 'tipe' => 'BD', 'jam_mulai' => $log->jam_mulai->format('Y-m-d H:i')];

    // Tanpa status: digest menganggap belum dikerjakan
    $digest = DailyP2hDigest::build(Carbon::parse('2026-10-09'));
    expect(collect($digest['units'])->firstWhere('no_unit', 'LV-70')['bd_progress_status'])->toBe('belum');

    $this->actingAs($admin)->patch(route('downtime.update', $log), [...$payload, 'progress_status' => 'rusak'])
        ->assertSessionHasErrors('progress_status');

    $this->actingAs($admin)->patch(route('downtime.update', $log), [...$payload, 'progress_status' => 'menunggu_part'])
        ->assertSessionHasNoErrors();

    $fresh = $log->fresh();
    expect($fresh->progress_status)->toBe(App\Enums\DowntimeProgress::MenungguPart)
        ->and($fresh->progress_updated_at)->not->toBeNull();

    $unitRow = collect(DailyP2hDigest::build(Carbon::parse('2026-10-09'))['units'])->firstWhere('no_unit', 'LV-70');
    expect($unitRow['bd_progress_status'])->toBe('menunggu_part')
        ->and($unitRow['bd_progress_updated_at'])->not->toBeNull();
});

test('wash date from P2H drives days-since-washed in the digest and check-slot prefill', function () {
    $admin = User::factory()->create()->assignRole('admin');
    $lama = availabilityUnit('LV-81');
    $sedang = availabilityUnit('LV-82');
    $baru = availabilityUnit('LV-83');
    availabilityUnit('LV-84'); // belum pernah tercatat dicuci

    availabilityEntry($lama, '2026-10-09 07:00', 'Layak')->update(['tanggal_cuci' => '2026-09-20']);
    availabilityEntry($sedang, '2026-10-09 07:00', 'Layak')->update(['tanggal_cuci' => '2026-10-01']);
    // Cuci lama lalu dicuci lagi: yang dipakai tanggal terbaru
    availabilityEntry($baru, '2026-10-05 07:00', 'Layak')->update(['tanggal_cuci' => '2026-09-01']);
    availabilityEntry($baru, '2026-10-10 07:00', 'Layak')->update(['tanggal_cuci' => '2026-10-08']);

    $cuci = collect(DailyP2hDigest::build(Carbon::parse('2026-10-10'))['cuci'])->keyBy('no_unit');

    expect($cuci['LV-81'])->toMatchArray(['hari' => 20, 'level' => 'merah'])
        ->and($cuci['LV-82'])->toMatchArray(['hari' => 9, 'level' => 'kuning'])
        ->and($cuci['LV-83'])->toMatchArray(['tanggal' => '2026-10-08', 'hari' => 2, 'level' => 'hijau'])
        ->and($cuci['LV-84'])->toMatchArray(['tanggal' => null, 'hari' => null, 'level' => null])
        ->and($cuci->keys()->take(2)->all())->toBe(['LV-81', 'LV-82']);

    $this->actingAs($admin)->getJson(route('p2h.check-slot', ['unit_id' => $baru->id]))
        ->assertOk()->assertJsonPath('last_tanggal_cuci', '2026-10-08');
    $this->actingAs($admin)->getJson(route('p2h.check-slot', ['unit_id' => Unit::where('no_unit', 'LV-84')->value('id')]))
        ->assertOk()->assertJsonPath('last_tanggal_cuci', null);
});
