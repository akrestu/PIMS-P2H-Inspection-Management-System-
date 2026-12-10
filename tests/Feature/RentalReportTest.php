<?php

use App\Exports\RentalInvoiceExport;
use App\Models\RentalContract;
use App\Models\RentalShiftLog;
use App\Models\Unit;
use App\Models\User;
use App\Models\Vendor;
use App\Support\RentalReport;
use Illuminate\Support\Carbon;
use Maatwebsite\Excel\Facades\Excel;
use Spatie\Permission\Models\Role;

beforeEach(function () {
    foreach (['driver', 'admin', 'manager'] as $role) {
        Role::findOrCreate($role);
    }
    $this->travelTo(Carbon::parse('2026-12-10 09:00'));
    $this->admin = User::factory()->create()->assignRole('admin');
    $vendor = Vendor::create(['nama' => 'PT Maju']);
    $this->bus = Unit::create(['no_unit' => 'RMH 01', 'jenis_unit' => 'Bus', 'status' => 'active', 'ownership' => 'rental', 'vendor_id' => $vendor->id]);
    RentalContract::create(['unit_id' => $this->bus->id, 'mulai' => '2026-11-11', 'tarif_bulanan' => 30000000]);

    RentalShiftLog::create(['unit_id' => $this->bus->id, 'tanggal' => '2026-11-11', 'shift' => 'Shift I', 'status' => 'ready', 'jam_datang' => '05:30']);
    RentalShiftLog::create(['unit_id' => $this->bus->id, 'tanggal' => '2026-11-11', 'shift' => 'Shift II', 'status' => 'ready', 'jam_datang' => '18:10']);
    RentalShiftLog::create(['unit_id' => $this->bus->id, 'tanggal' => '2026-11-12', 'shift' => 'Shift I', 'status' => 'bd', 'jam_datang' => '05:20', 'keterangan' => 'AC rusak']);
    RentalShiftLog::create(['unit_id' => $this->bus->id, 'tanggal' => '2026-11-12', 'shift' => 'Shift II', 'status' => 'tidak_datang']);
    RentalShiftLog::create(['unit_id' => $this->bus->id, 'tanggal' => '2026-11-13', 'shift' => 'Shift I', 'status' => 'ready', 'jam_datang' => '05:35', 'unit_pengganti' => 'RMH 09']);
});

test('timesheet cells mark statuses, arrival times and out-of-contract days', function () {
    $report = RentalReport::build('2026-11', null, ['ttd2_nama' => 'Siti']);
    $cells = $report['timesheet'][0]['cells'];

    expect($cells['Shift I']['2026-11-10']['kode'])->toBe('') // sebelum kontrak
        ->and($cells['Shift I']['2026-11-11'])->toMatchArray(['kode' => 'R', 'jam' => '05:30', 'terlambat' => false])
        ->and($cells['Shift II']['2026-11-11'])->toMatchArray(['kode' => 'R', 'jam' => '18:10', 'terlambat' => true])
        ->and($cells['Shift I']['2026-11-12']['kode'])->toBe('BD')
        ->and($cells['Shift II']['2026-11-12']['kode'])->toBe('TD')
        ->and($cells['Shift I']['2026-11-13']['pengganti'])->toBeTrue()
        ->and($cells['Shift I']['2026-11-14']['kode'])->toBe('?');

    expect($report['signers'][0]['jabatan'])->toBe('Admin PIMS')
        ->and($report['signers'][1])->toMatchArray(['nama' => 'Siti', 'jabatan' => 'HRGA Officer']);
});

test('event list explains deductions, lateness and replacements', function () {
    $events = RentalReport::build('2026-11', null, [])['events'];

    expect($events)->toHaveCount(4)
        ->and(collect($events)->pluck('kejadian')->all())->toBe([
            'Ready, terlambat', 'Breakdown', 'Tidak datang', 'Ready, unit pengganti',
        ])
        ->and($events[1])->toMatchArray(['keterangan' => 'AC rusak', 'dipotong' => true])
        ->and($events[0]['dipotong'])->toBeFalse();
});

test('admin downloads the PDF report', function () {
    $this->actingAs($this->admin)
        ->get('/rental/invoices/pdf?bulan=2026-11&ttd1_nama=Andi&ttd2_nama=Siti')
        ->assertOk()
        ->assertHeader('content-type', 'application/pdf');
});

test('admin downloads the Excel report with three sheets', function () {
    Excel::fake();

    $this->actingAs($this->admin)->get('/rental/invoices/excel?bulan=2026-11')->assertOk();

    Excel::assertDownloaded('laporan-tagihan-rental-2026-11.xlsx', function (RentalInvoiceExport $export) {
        return count($export->sheets()) === 3;
    });
});

test('Excel sheets render without errors', function () {
    $export = new RentalInvoiceExport(RentalReport::build('2026-11', null, ['ttd1_nama' => 'Andi']));
    $raw = Excel::raw($export, Maatwebsite\Excel\Excel::XLSX);

    expect(strlen($raw))->toBeGreaterThan(1000);
});

test('report downloads are admin only and need a month', function () {
    $manager = User::factory()->create()->assignRole('manager');

    $this->actingAs($manager)->get('/rental/invoices/pdf?bulan=2026-11')->assertForbidden();
    $this->actingAs($this->admin)->get('/rental/invoices/pdf')->assertSessionHasErrors('bulan');
});
