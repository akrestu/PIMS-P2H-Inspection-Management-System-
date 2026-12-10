<?php

namespace App\Exports;

use Illuminate\Support\Carbon;
use Maatwebsite\Excel\Concerns\FromArray;
use Maatwebsite\Excel\Concerns\WithEvents;
use Maatwebsite\Excel\Concerns\WithMultipleSheets;
use Maatwebsite\Excel\Concerns\WithTitle;
use Maatwebsite\Excel\Events\AfterSheet;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Border;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;

/**
 * Laporan tagihan rental untuk finance: sheet Rekap (dengan tanda tangan),
 * Timesheet (status per shift per tanggal), dan Rincian kejadian.
 *
 * @param  array  $report  hasil RentalReport::build()
 */
class RentalInvoiceExport implements WithMultipleSheets
{
    private const RP = '"Rp "#,##0.00';

    private const RP0 = '"Rp "#,##0';

    public function __construct(private array $report) {}

    public function sheets(): array
    {
        return [$this->rekapSheet(), $this->timesheetSheet(), $this->eventsSheet()];
    }

    private function rekapSheet(): object
    {
        $r = $this->report;
        $rekap = $r['rekap'];
        $rows = [
            ['LAPORAN TAGIHAN UNIT RENTAL'],
            ["Periode {$r['label']} ({$rekap['hari']} hari, {$rekap['shift_per_bulan']} shift) · Vendor: ".($r['vendor_filter'] ?? 'Semua vendor')],
            ["Tarif per shift = tarif bulanan ÷ {$rekap['shift_per_bulan']}. Shift Ready ditagih; BD dan bus tidak datang dipotong; shift belum diisi tidak ditagih. Pembulatan rupiah pada total."],
            [],
        ];
        $header = ['Vendor', 'No. Unit', 'Jenis', 'No. Kontrak', 'Tarif/Bulan', 'Shift Kontrak', 'Ready', 'BD', 'Tidak Datang',
            'Belum Diisi', 'Terlambat', 'Pengganti', 'Nilai Kontrak', 'Potongan', 'Tagihan'];
        $headerRows = [];
        $registerRows = [];
        $totalRows = [];
        $money = [];

        foreach ($rekap['vendors'] as $g) {
            if (! empty($g['register'])) {
                $registerRows[] = count($rows) + 1;
                $rows[] = ["No. Register: {$g['register']}"];
            }

            $headerRows[] = count($rows) + 1;
            $rows[] = $header;

            foreach ($g['units'] as $u) {
                $money[] = count($rows) + 1;
                $rows[] = [
                    $g['vendor']['nama'] ?? '-', $u['unit']['no_unit'], $u['unit']['jenis_unit'],
                    implode(', ', $u['no_kontrak']) ?: '-',
                    count($u['tarif_bulanan']) === 1 ? $u['tarif_bulanan'][0] : implode(' / ', $u['tarif_bulanan']),
                    $u['shift_kontrak'], $u['ready'], $u['bd'], $u['tidak_datang'], $u['belum_diisi'],
                    $u['terlambat'], $u['pengganti'], $u['nilai_kontrak'], $u['potongan'], $u['tagihan'],
                ];
            }

            $tot = $g['total'];
            $totalRows[] = count($rows) + 1;
            $rows[] = ['Total '.($g['vendor']['nama'] ?? ''), '', '', '', '', $tot['shift_kontrak'], $tot['ready'], $tot['bd'],
                $tot['tidak_datang'], $tot['belum_diisi'], $tot['terlambat'], $tot['pengganti'],
                $tot['nilai_kontrak'], $tot['potongan'], $tot['tagihan']];

            if ($g['invoice']) {
                $rows[] = ['Tagihan vendor'.($g['invoice']['no_invoice'] ? " (No. {$g['invoice']['no_invoice']})" : ''), '', '', '', '', '', '', '', '', '', '', '', '', 'Nominal', $g['invoice']['nominal']];
                $rows[] = ['Selisih tagihan vendor − PIMS'.($g['invoice']['catatan'] ? " · {$g['invoice']['catatan']}" : ''), '', '', '', '', '', '', '', '', '', '', '', '', 'Selisih', $g['invoice']['selisih']];
                $money[] = count($rows) - 1;
                $money[] = count($rows);
            }

            $rows[] = [];
        }

        $t = $rekap['total'];
        $grandRow = count($rows) + 1;
        $rows[] = ["TOTAL SELURUH VENDOR ({$t['unit']} unit)", '', '', '', '', $t['shift_kontrak'], $t['ready'], $t['bd'],
            $t['tidak_datang'], $t['belum_diisi'], $t['terlambat'], $t['pengganti'], $t['nilai_kontrak'], $t['potongan'], $t['tagihan']];

        $rows[] = [];
        $rows[] = [];
        $signRow = count($rows) + 1;
        [$s1, $s2] = $r['signers'];
        $rows[] = ["{$s1['peran']},", '', '', '', '', '', '', '', '', '', "{$s2['peran']},"];
        $rows[] = [];
        $rows[] = [];
        $rows[] = [];
        $rows[] = [$s1['nama'] ?: '(..............................)', '', '', '', '', '', '', '', '', '', $s2['nama'] ?: '(..............................)'];
        $rows[] = [$s1['jabatan'], '', '', '', '', '', '', '', '', '', $s2['jabatan']];

        return self::sheet('Rekap', $rows, function (Worksheet $sheet) use ($headerRows, $registerRows, $totalRows, $money, $grandRow, $signRow) {
            foreach ($registerRows as $rr) {
                $sheet->getStyle("A{$rr}")->getFont()->setBold(true);
            }

            $sheet->mergeCells('A1:O1');
            $sheet->mergeCells('A2:O2');
            $sheet->mergeCells('A3:O3');
            $sheet->getStyle('A1')->getFont()->setBold(true)->setSize(14);
            $sheet->getStyle('A2:A3')->getFont()->getColor()->setARGB('FF555555');
            $sheet->getStyle('A3')->getAlignment()->setWrapText(true);
            $sheet->getRowDimension(3)->setRowHeight(28);

            foreach ($headerRows as $h) {
                self::headerStyle($sheet, "A{$h}:O{$h}");
            }

            foreach ([...$totalRows, $grandRow] as $tr) {
                $sheet->getStyle("A{$tr}:O{$tr}")->getFont()->setBold(true);
                $sheet->getStyle("A{$tr}:O{$tr}")->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setARGB('FFF1F5F9');
            }

            foreach ($money as $m) {
                $sheet->getStyle("E{$m}")->getNumberFormat()->setFormatCode(self::RP0);
                $sheet->getStyle("M{$m}:O{$m}")->getNumberFormat()->setFormatCode(self::RP);
            }

            foreach ([...$totalRows, $grandRow] as $tr) {
                $sheet->getStyle("M{$tr}:O{$tr}")->getNumberFormat()->setFormatCode(self::RP0);
            }

            foreach (['A' => 26, 'B' => 12, 'C' => 13, 'D' => 16, 'E' => 16] as $col => $w) {
                $sheet->getColumnDimension($col)->setWidth($w);
            }

            foreach (range('F', 'L') as $col) {
                $sheet->getColumnDimension($col)->setWidth(10);
            }

            foreach (['M', 'N', 'O'] as $col) {
                $sheet->getColumnDimension($col)->setWidth(18);
            }

            $last = $signRow + 5;
            $sheet->getStyle("A{$signRow}:O{$last}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_LEFT);
            $sheet->getStyle('A'.($signRow + 4).':O'.($signRow + 4))->getFont()->setBold(true)->setUnderline(true);
        });
    }

    private function timesheetSheet(): object
    {
        $r = $this->report;
        $days = $r['days'];
        $rows = [
            ["TIMESHEET UNIT RENTAL — {$r['label']}"],
            ['R = Ready, BD = Breakdown, TD = Tidak datang (bus), ? = belum diisi, kosong = di luar kontrak. Bus: jam datang; terlambat bila Shift I > '
                .$r['batas']['Shift I'].', Shift II > '.$r['batas']['Shift II'].'. * = unit pengganti.'],
            [],
            ['Vendor', 'No. Unit', 'Shift', ...array_map(fn ($d) => (int) substr($d, 8), $days)],
        ];
        $marks = [];

        foreach ($r['timesheet'] as $row) {
            foreach (['Shift I', 'Shift II'] as $shift) {
                $line = [$row['vendor'], $row['unit']['no_unit'], $shift];

                foreach ($days as $i => $d) {
                    $c = $row['cells'][$shift][$d];
                    $text = $c['kode'] === 'R' && $c['jam'] ? $c['jam'] : $c['kode'];
                    $line[] = $text.($c['pengganti'] ? '*' : '');
                    $style = match (true) {
                        $c['kode'] === 'BD' => 'FFFEE2E2',
                        $c['kode'] === 'TD' => 'FFFEF3C7',
                        $c['kode'] === '?' => 'FFF3F4F6',
                        default => null,
                    };
                    $cell = Coordinate::stringFromColumnIndex($i + 4).(count($rows) + 1);

                    if ($style || $c['terlambat']) {
                        $marks[$cell] = ['fill' => $style, 'late' => $c['terlambat']];
                    }
                }

                $rows[] = $line;
            }
        }

        $lastCol = Coordinate::stringFromColumnIndex(count($days) + 3);
        $lastRow = count($rows);

        return self::sheet('Timesheet', $rows, function (Worksheet $sheet) use ($marks, $lastCol, $lastRow) {
            $sheet->mergeCells("A1:{$lastCol}1");
            $sheet->mergeCells("A2:{$lastCol}2");
            $sheet->getStyle('A1')->getFont()->setBold(true)->setSize(14);
            $sheet->getStyle('A2')->getFont()->getColor()->setARGB('FF555555');
            self::headerStyle($sheet, "A4:{$lastCol}4");

            if ($lastRow >= 5) {
                $sheet->getStyle("A5:{$lastCol}{$lastRow}")->applyFromArray([
                    'borders' => ['allBorders' => ['borderStyle' => Border::BORDER_THIN, 'color' => ['argb' => 'FFDDDDDD']]],
                ]);
                $sheet->getStyle("D5:{$lastCol}{$lastRow}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);
            }

            foreach ($marks as $cell => $m) {
                if ($m['fill']) {
                    $sheet->getStyle($cell)->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setARGB($m['fill']);
                }

                if ($m['late']) {
                    $sheet->getStyle($cell)->getFont()->setBold(true)->getColor()->setARGB('FFB91C1C');
                }
            }

            $sheet->getColumnDimension('A')->setWidth(22);
            $sheet->getColumnDimension('B')->setWidth(12);
            $sheet->getColumnDimension('C')->setWidth(9);

            for ($i = 4; $i <= Coordinate::columnIndexFromString($lastCol); $i++) {
                $sheet->getColumnDimension(Coordinate::stringFromColumnIndex($i))->setWidth(6.5);
            }

            $sheet->freezePane('D5');
        });
    }

    private function eventsSheet(): object
    {
        $r = $this->report;
        $rows = [
            ["RINCIAN KEJADIAN — {$r['label']}"],
            ['Dasar potongan (BD / tidak datang), keterlambatan bus, dan unit pengganti.'],
            [],
            ['No', 'Tanggal', 'Shift', 'Vendor', 'No. Unit', 'Kejadian', 'Jam Datang', 'Unit Pengganti', 'Keterangan', 'Dipotong'],
        ];

        foreach ($r['events'] as $i => $e) {
            $rows[] = [
                $i + 1, Carbon::parse($e['tanggal'])->format('d/m/Y'), $e['shift'], $e['vendor'], $e['no_unit'],
                $e['kejadian'], $e['jam_datang'] ?? '-', $e['unit_pengganti'] ?? '-', $e['keterangan'] ?? '-',
                $e['dipotong'] ? 'Ya' : 'Tidak',
            ];
        }

        $lastRow = count($rows);

        return self::sheet('Rincian', $rows, function (Worksheet $sheet) use ($lastRow) {
            $sheet->mergeCells('A1:J1');
            $sheet->getStyle('A1')->getFont()->setBold(true)->setSize(14);
            $sheet->getStyle('A2')->getFont()->getColor()->setARGB('FF555555');
            self::headerStyle($sheet, 'A4:J4');

            if ($lastRow >= 5) {
                $sheet->getStyle("A5:J{$lastRow}")->applyFromArray([
                    'alignment' => ['vertical' => Alignment::VERTICAL_TOP, 'wrapText' => true],
                    'borders' => ['allBorders' => ['borderStyle' => Border::BORDER_THIN, 'color' => ['argb' => 'FFDDDDDD']]],
                ]);
            }

            foreach (['A' => 5, 'B' => 12, 'C' => 9, 'D' => 22, 'E' => 12, 'F' => 26, 'G' => 11, 'H' => 15, 'I' => 40, 'J' => 10] as $col => $w) {
                $sheet->getColumnDimension($col)->setWidth($w);
            }
        });
    }

    private static function headerStyle(Worksheet $sheet, string $range): void
    {
        $sheet->getStyle($range)->applyFromArray([
            'font' => ['bold' => true, 'color' => ['argb' => 'FFFFFFFF']],
            'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['argb' => 'FF1E3A5F']],
            'alignment' => ['horizontal' => Alignment::HORIZONTAL_CENTER, 'vertical' => Alignment::VERTICAL_CENTER, 'wrapText' => true],
        ]);
    }

    /** Sheet sederhana: data array + gaya tambahan setelah sheet dibuat. */
    private static function sheet(string $title, array $rows, \Closure $style): object
    {
        return new class($title, $rows, $style) implements FromArray, WithEvents, WithTitle
        {
            public function __construct(private string $title, private array $rows, private \Closure $style) {}

            public function array(): array
            {
                return $this->rows;
            }

            public function title(): string
            {
                return $this->title;
            }

            public function registerEvents(): array
            {
                return [AfterSheet::class => fn (AfterSheet $e) => ($this->style)($e->sheet->getDelegate())];
            }
        };
    }
}
