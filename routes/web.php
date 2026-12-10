<?php

use App\Http\Controllers\AppSettingController;
use App\Http\Controllers\AuditLogController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DataExportController;
use App\Http\Controllers\DriverDashboardController;
use App\Http\Controllers\LiveMonitoringController;
use App\Http\Controllers\MonitoringController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\P2hApprovalController;
use App\Http\Controllers\P2hComplianceController;
use App\Http\Controllers\P2hDailySummaryController;
use App\Http\Controllers\P2hExportController;
use App\Http\Controllers\P2hFileController;
use App\Http\Controllers\P2hFindingController;
use App\Http\Controllers\P2hPeriodReportController;
use App\Http\Controllers\P2hSessionController;
use App\Http\Controllers\PublicReportController;
use App\Http\Controllers\Rental\RentalContractController;
use App\Http\Controllers\Rental\RentalInvoiceController;
use App\Http\Controllers\Rental\RentalPerformanceController;
use App\Http\Controllers\Rental\RentalShiftController;
use App\Http\Controllers\Rental\VendorController;
use App\Http\Controllers\SiteController;
use App\Http\Controllers\UnitAnalyticsController;
use App\Http\Controllers\UnitController;
use App\Http\Controllers\UnitDailyMonitoringController;
use App\Http\Controllers\UnitDowntimeController;
use App\Http\Controllers\UserController;
use Illuminate\Support\Facades\Route;

// Root redirect: role-aware
Route::get('/', function () {
    if (! auth()->check()) {
        return redirect()->route('login');
    }

    $user = auth()->user();

    if ($user->hasAnyRole(['admin', 'manager'])) {
        return redirect()->route('dashboard');
    }

    if ($user->hasRole('driver')) {
        return redirect()->route('driver.dashboard');
    }

    return redirect()->route('login')->withErrors([
        'nik' => 'Akun Anda belum memiliki role yang valid. Hubungi administrator.',
    ]);
})->name('home');

// Rekap P2H bulanan publik (read-only, tanpa login) lewat link bertoken
Route::get('/laporan/{token}', [PublicReportController::class, 'show'])
    ->middleware('throttle:60,1')
    ->name('public.report');

// Link rekap publik dikelola admin
Route::middleware(['auth', 'role:admin'])
    ->post('/app-settings/public-link', [AppSettingController::class, 'publicLink'])
    ->name('app-settings.public-link');

Route::middleware(['auth'])->group(function () {
    // Dashboard — admin & manager only; driver diarahkan ke /driver/dashboard
    Route::get('/dashboard', function () {
        if (auth()->user()->hasRole('driver') && ! auth()->user()->hasAnyRole(['admin', 'manager'])) {
            return redirect()->route('driver.dashboard');
        }

        return app(DashboardController::class)->index(request());
    })->middleware('role:admin|manager|driver')->name('dashboard');

    // Driver Dashboard
    Route::get('/driver/dashboard', [DriverDashboardController::class, 'index'])
        ->middleware('role:driver')
        ->name('driver.dashboard');

    // P2H
    Route::middleware(['role:admin|manager|driver'])->group(function () {
        Route::get('/p2h', [P2hSessionController::class, 'index'])->name('p2h.index');
        Route::get('/p2h/form', [P2hSessionController::class, 'create'])->name('p2h.create');
        Route::post('/p2h', [P2hSessionController::class, 'store'])->name('p2h.store');
        Route::get('/p2h/terkirim/{entry}', [P2hSessionController::class, 'submitted'])->name('p2h.submitted');

        // AJAX — cek slot unit hari ini
        Route::get('/api/p2h/check-slot', [P2hSessionController::class, 'checkSlot'])->name('p2h.check-slot');
    });

    // Ringkasan harian WhatsApp & pelacakan temuan — must be before /p2h/{session}
    Route::middleware(['role:admin|manager'])->group(function () {
        Route::get('/p2h/daily-summary', [P2hDailySummaryController::class, 'index'])->name('p2h.daily-summary');
        Route::post('/p2h/daily-summary/ai', [P2hDailySummaryController::class, 'generateAi'])
            ->middleware('throttle:10,1')
            ->name('p2h.daily-summary.ai');
        Route::get('/p2h/period-report', [P2hPeriodReportController::class, 'index'])->name('p2h.period-report');
        Route::post('/p2h/period-report/ai', [P2hPeriodReportController::class, 'generateAi'])
            ->middleware('throttle:10,1')
            ->name('p2h.period-report.ai');
        Route::get('/p2h/period-report/pdf', [P2hPeriodReportController::class, 'pdf'])->name('p2h.period-report.pdf');
        Route::get('/unit-analytics', [UnitAnalyticsController::class, 'index'])->name('unit-analytics.index');
        Route::get('/unit-monitoring', [UnitDailyMonitoringController::class, 'index'])->name('unit-monitoring.index');
        Route::get('/unit-monitoring/excel', [UnitDailyMonitoringController::class, 'excel'])
            ->middleware('throttle:10,1')
            ->name('unit-monitoring.excel');
    });

    // Temuan P2H — driver hanya temuan yang ditugaskan kepadanya (P2hFindingPolicy)
    Route::middleware(['role:admin|manager|driver'])->group(function () {
        Route::get('/p2h/findings', [P2hFindingController::class, 'index'])->name('p2h.findings.index');
        Route::post('/p2h/findings/batch', [P2hFindingController::class, 'batchUpdate'])->name('p2h.findings.batch-update');
        Route::patch('/p2h/findings/{finding}', [P2hFindingController::class, 'update'])->name('p2h.findings.update');
        Route::get('/p2h/findings/{finding}/photo', [P2hFindingController::class, 'photo'])->name('p2h.findings.photo');
        Route::post('/p2h/findings/{finding}/suggest', [P2hFindingController::class, 'suggest'])
            ->middleware('throttle:20,1')
            ->name('p2h.findings.suggest');
    });

    Route::middleware(['role:admin|manager|driver'])->group(function () {
        // P2H Approval (jabatan Approval + Admin/Manager) — must be before /{session} to avoid conflict
        Route::get('/p2h/approvals', [P2hApprovalController::class, 'index'])->name('p2h.approvals');
        Route::get('/p2h/entries/{entry}/detail', [P2hApprovalController::class, 'detail'])->name('p2h.entry.detail');
        Route::patch('/p2h/entries/{entry}/approve', [P2hApprovalController::class, 'approve'])->name('p2h.approve');
        Route::patch('/p2h/entries/{entry}/reject', [P2hApprovalController::class, 'reject'])->name('p2h.reject');

        Route::get('/p2h/entries/{entry}/signature/{type}', [P2hFileController::class, 'signature'])
            ->whereIn('type', ['submitter', 'approver'])
            ->name('p2h.signature');
        Route::get('/p2h/attachments/{attachment}', [P2hFileController::class, 'attachment'])
            ->name('p2h.attachment');
        Route::get('/p2h/{session}', [P2hSessionController::class, 'show'])->name('p2h.show');
        Route::get('/p2h/{session}/export-pdf', [P2hExportController::class, 'exportPdf'])->name('p2h.export-pdf');
    });

    // Notifications
    Route::get('/notifications', [NotificationController::class, 'index'])->name('notifications.index');
    Route::patch('/notifications/{id}/read', [NotificationController::class, 'markRead'])->name('notifications.read');
    Route::post('/notifications/read-all', [NotificationController::class, 'markAllRead'])->name('notifications.read-all');
    Route::delete('/notifications/{id}', [NotificationController::class, 'destroy'])->name('notifications.destroy');
    Route::delete('/notifications', [NotificationController::class, 'destroyAll'])->name('notifications.destroy-all');

    // Monitoring P2H — admin, manager, dan driver staff/sr.staff (data dibatasi di controller)
    Route::get('/monitoring', [MonitoringController::class, 'index'])
        ->middleware(['role:admin|manager|driver'])
        ->name('monitoring.index');

    // Monitoring P2H hari ini (live) — data unit dibatasi di controller
    Route::get('/monitoring-p2h', [LiveMonitoringController::class, 'index'])
        ->middleware(['role:admin|manager|driver'])
        ->name('monitoring-p2h.index');
    Route::post('/monitoring-p2h/ingatkan', [LiveMonitoringController::class, 'remind'])
        ->middleware(['role:admin|manager|driver', 'throttle:20,1'])
        ->name('monitoring-p2h.remind');

    // Monitoring P2H — admin, manager, dan driver dengan jabatan Approval/User LV 2
    Route::get('/p2h-compliance', [P2hComplianceController::class, 'index'])
        ->middleware(['role:admin|manager|driver'])
        ->name('p2h.compliance');

    // Downtime Log — admin & manager
    Route::middleware(['role:admin|manager'])->group(function () {
        Route::get('/downtime', [UnitDowntimeController::class, 'index'])->name('downtime.index');
        Route::post('/downtime', [UnitDowntimeController::class, 'store'])->name('downtime.store');
        Route::patch('/downtime/{log}', [UnitDowntimeController::class, 'update'])->name('downtime.update');
        Route::delete('/downtime/{log}', [UnitDowntimeController::class, 'destroy'])->name('downtime.destroy');
    });

    // Admin only
    Route::middleware(['role:admin'])->group(function () {
        // Unit rental: vendor & periode kontrak bertarif
        Route::prefix('rental')->name('rental.')->group(function () {
            Route::get('/vendors', [VendorController::class, 'index'])->name('vendors.index');
            Route::post('/vendors', [VendorController::class, 'store'])->name('vendors.store');
            Route::put('/vendors/{vendor}', [VendorController::class, 'update'])->name('vendors.update');
            Route::delete('/vendors/{vendor}', [VendorController::class, 'destroy'])->name('vendors.destroy');
            Route::get('/contracts', [RentalContractController::class, 'index'])->name('contracts.index');
            Route::post('/contracts', [RentalContractController::class, 'store'])->name('contracts.store');
            Route::put('/contracts/{contract}', [RentalContractController::class, 'update'])->name('contracts.update');
            Route::delete('/contracts/{contract}', [RentalContractController::class, 'destroy'])->name('contracts.destroy');
            Route::get('/shifts', [RentalShiftController::class, 'index'])->name('shifts.index');
            Route::post('/shifts', [RentalShiftController::class, 'store'])->name('shifts.store');
            Route::get('/performance', [RentalPerformanceController::class, 'index'])->name('performance.index');
            Route::get('/invoices', [RentalInvoiceController::class, 'index'])->name('invoices.index');
            Route::get('/invoices/pdf', [RentalInvoiceController::class, 'pdf'])->middleware('throttle:10,1')->name('invoices.pdf');
            Route::get('/invoices/excel', [RentalInvoiceController::class, 'excel'])->middleware('throttle:10,1')->name('invoices.excel');
            Route::post('/invoices/vendor', [RentalInvoiceController::class, 'saveVendorInvoice'])->name('invoices.vendor');
        });

        // Approve massal P2H LV yang menumpuk karena PIC tidak merespons
        Route::post('/p2h/approvals/bulk-approve', [P2hApprovalController::class, 'bulkApprove'])
            ->middleware('throttle:5,1')
            ->name('p2h.approvals.bulk-approve');
        Route::delete('/p2h/{session}', [P2hSessionController::class, 'destroy'])->name('p2h.destroy');
        Route::delete('/p2h/{session}/entries/{entry}', [P2hSessionController::class, 'destroyEntry'])->name('p2h.entries.destroy');
        Route::get('/audit-log', [AuditLogController::class, 'index'])->name('audit-log.index');
        Route::get('/app-settings', [AppSettingController::class, 'index'])->name('app-settings.index');
        Route::post('/app-settings', [AppSettingController::class, 'update'])->name('app-settings.update');
        Route::delete('/units/{id}/force', [UnitController::class, 'forceDestroy'])->whereNumber('id')->name('units.force-delete');
        Route::delete('/sites/{id}/force', [SiteController::class, 'forceDestroy'])->whereNumber('id')->name('sites.force-delete');
        Route::delete('/units/trashed/force', [UnitController::class, 'forceDestroyBatch'])->name('units.batch-force-delete');
        Route::delete('/sites/trashed/force', [SiteController::class, 'forceDestroyBatch'])->name('sites.batch-force-delete');
    });

    // Admin & Manager
    Route::middleware(['role:admin|manager'])->group(function () {
        Route::get('/units/export', [UnitController::class, 'export'])->name('units.export');
        Route::get('/units/import-template', [UnitController::class, 'importTemplate'])->name('units.import-template');
        Route::post('/units/import', [UnitController::class, 'import'])->middleware('throttle:5,1')->name('units.import');
        Route::delete('/units/batch', [UnitController::class, 'destroyBatch'])->name('units.batch-destroy');
        Route::get('/units/trashed', [UnitController::class, 'trashed'])->name('units.trashed');
        Route::post('/units/{id}/restore', [UnitController::class, 'restore'])->whereNumber('id')->name('units.restore');
        Route::post('/units/trashed/restore', [UnitController::class, 'restoreBatch'])->name('units.batch-restore');
        Route::patch('/units/{unit}/status', [UnitController::class, 'updateStatus'])->name('units.status');
        Route::resource('units', UnitController::class)->except(['show']);

        Route::delete('/sites/batch', [SiteController::class, 'destroyBatch'])->name('sites.batch-destroy');
        Route::get('/sites/trashed', [SiteController::class, 'trashed'])->name('sites.trashed');
        Route::post('/sites/{id}/restore', [SiteController::class, 'restore'])->whereNumber('id')->name('sites.restore');
        Route::post('/sites/trashed/restore', [SiteController::class, 'restoreBatch'])->name('sites.batch-restore');
        Route::resource('sites', SiteController::class)->except(['show']);

        Route::delete('/users/batch', [UserController::class, 'destroyBatch'])->name('users.batch-destroy');
        Route::resource('users', UserController::class)->only(['index', 'store', 'update', 'destroy']);
        Route::get('/users/export', [UserController::class, 'export'])->name('users.export');
        Route::get('/users/import-template', [UserController::class, 'importTemplate'])->name('users.import-template');
        Route::post('/users/import', [UserController::class, 'import'])->middleware('throttle:5,1')->name('users.import');

        // Export PDF & Excel
        Route::get('/export/monitoring-pa/pdf', [DataExportController::class, 'monitoringPaPdf'])->name('export.monitoring-pa.pdf');
        Route::get('/export/monitoring-pa/excel', [DataExportController::class, 'monitoringPaExcel'])->name('export.monitoring-pa.excel');
        Route::get('/export/monitoring-p2h/pdf', [DataExportController::class, 'monitoringP2hPdf'])->name('export.monitoring-p2h.pdf');
        Route::get('/export/monitoring-p2h/excel', [DataExportController::class, 'monitoringP2hExcel'])->name('export.monitoring-p2h.excel');
    });

    // Export History P2H (semua role bisa, sesuai scope masing-masing)
    Route::middleware(['role:admin|manager|driver'])->group(function () {
        Route::get('/export/history-p2h/pdf', [DataExportController::class, 'historyP2hPdf'])->name('export.history-p2h.pdf');
        Route::get('/export/history-p2h/excel', [DataExportController::class, 'historyP2hExcel'])->name('export.history-p2h.excel');
    });
});

require __DIR__.'/settings.php';

// Halaman cek visual komponen design system (hanya environment local)
if (app()->isLocal()) {
    Route::inertia('/_dev/komponen', 'dev/komponen')->name('dev.components');
}
