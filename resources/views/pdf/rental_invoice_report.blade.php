<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <title>Laporan Tagihan Unit Rental {{ $report['label'] }}</title>
    <style>
        @page { size: A4 landscape; margin: 12mm 10mm; }
        * { box-sizing: border-box; }
        body { font-family: Arial, sans-serif; font-size: 9px; color: #111; line-height: 1.3; }
        h1 { font-size: 15px; margin: 0; letter-spacing: .4px; }
        .sub { color: #555; font-size: 9px; margin-top: 2px; }
        .meta { margin: 6px 0 10px; }
        .meta td { padding: 1px 10px 1px 0; }
        h2 { font-size: 10px; margin: 12px 0 5px; padding: 3px 6px; background: #1f2937; color: #fff; }
        h3 { font-size: 10px; margin: 8px 0 4px; }
        table.data { width: 100%; border-collapse: collapse; }
        table.data th, table.data td { border: 1px solid #bbb; padding: 3px 4px; text-align: left; vertical-align: top; }
        table.data th { background: #f1f5f9; font-size: 8px; text-transform: uppercase; }
        table.data td.r, table.data th.r { text-align: right; }
        table.data tr.total td { background: #f8fafc; font-weight: bold; }
        table.ts { width: 100%; border-collapse: collapse; table-layout: fixed; }
        table.ts th, table.ts td { border: 1px solid #ccc; padding: 1px 0; text-align: center; font-size: 6.5px; }
        table.ts th { background: #f1f5f9; }
        table.ts td.u { text-align: left; padding-left: 3px; font-size: 7px; }
        .bd { background: #fee2e2; color: #b91c1c; font-weight: bold; }
        .td { background: #fef3c7; color: #b45309; font-weight: bold; }
        .q { background: #f3f4f6; color: #9ca3af; }
        .late { color: #b91c1c; font-weight: bold; }
        .rp { color: #1d4ed8; }
        .red { color: #b91c1c; } .amber { color: #b45309; } .green { color: #15803d; }
        .muted { color: #777; }
        .note { margin-top: 4px; font-size: 8px; color: #444; }
        .warn { margin: 6px 0; padding: 5px 7px; border: 1px solid #f59e0b; background: #fffbeb; }
        .sign { width: 100%; margin-top: 22px; page-break-inside: avoid; }
        .sign td { width: 50%; text-align: center; vertical-align: top; }
        .sign .space { height: 55px; }
        .sign .name { font-weight: bold; text-decoration: underline; }
        .page-break { page-break-before: always; }
        .footer { margin-top: 12px; font-size: 7.5px; color: #777; border-top: 1px solid #ccc; padding-top: 3px; }
    </style>
</head>
<body>
    @php
        $rekap = $report['rekap'];
        $t = $rekap['total'];
        $rp = fn ($v, $dec = 0) => 'Rp '.number_format((float) $v, $dec, ',', '.');
        $n = fn ($v) => number_format((float) $v, 0, ',', '.');
        $tgl = fn ($d) => \Illuminate\Support\Carbon::parse($d)->format('d/m/Y');
    @endphp

    <h1>LAPORAN TAGIHAN UNIT RENTAL</h1>
    <div class="sub">PIMS - P2H &amp; Inspection Management System</div>
    <table class="meta">
        <tr><td><b>Periode</b></td><td>{{ $report['label'] }} ({{ $rekap['hari'] }} hari · {{ $rekap['shift_per_bulan'] }} shift)</td></tr>
        <tr><td><b>Vendor</b></td><td>{{ $report['vendor_filter'] ?? 'Semua vendor' }}</td></tr>
        @php $nomor = collect($rekap['vendors'])->pluck('register')->filter()->values(); @endphp
        @if ($nomor->isNotEmpty())
            <tr><td><b>No. Register</b></td><td>{{ $nomor->implode(' · ') }}</td></tr>
        @endif
        <tr><td><b>Dasar perhitungan</b></td><td>Tarif per shift = tarif bulanan ÷ {{ $rekap['shift_per_bulan'] }} shift. Shift Ready ditagih; shift BD dan bus tidak datang dipotong. Pembulatan rupiah pada total.</td></tr>
    </table>

    @if ($t['belum_diisi'] > 0)
        <div class="warn">
            <b>Perhatian:</b> {{ $n($t['belum_diisi']) }} shift belum diisi statusnya (senilai {{ $rp($t['belum_diisi_nilai']) }}) dan belum ditagihkan dalam laporan ini.
        </div>
    @endif

    <h2>A. REKAP TAGIHAN</h2>
    @foreach ($rekap['vendors'] as $g)
        @if (! empty($g['register']))
            <div style="margin-top:8px"><b>No. Register:</b> {{ $g['register'] }}</div>
        @endif
        <h3>{{ $g['vendor']['nama'] ?? 'Tanpa vendor' }}
            <span class="muted" style="font-weight:normal">
                @if (! empty($g['vendor']['pic'])) · PIC {{ $g['vendor']['pic'] }} @endif
                @if (! empty($g['vendor']['no_hp'])) · {{ $g['vendor']['no_hp'] }} @endif
            </span>
        </h3>
        <table class="data">
            <tr>
                <th>No</th><th>No. Unit</th><th>Jenis</th><th>No. Kontrak</th><th class="r">Tarif/Bulan</th>
                <th class="r">Shift Kontrak</th><th class="r">Ready</th><th class="r">BD</th><th class="r">Tdk Datang</th>
                <th class="r">Blm Diisi</th><th class="r">Terlambat</th><th class="r">Pengganti</th>
                <th class="r">Potongan</th><th class="r">Tagihan</th>
            </tr>
            @foreach ($g['units'] as $i => $u)
                <tr>
                    <td>{{ $i + 1 }}</td>
                    <td><b>{{ $u['unit']['no_unit'] }}</b></td>
                    <td>{{ $u['unit']['jenis_unit'] }}</td>
                    <td>{{ implode(', ', $u['no_kontrak']) ?: '-' }}</td>
                    <td class="r">{{ collect($u['tarif_bulanan'])->map(fn ($x) => $rp($x))->implode(' / ') }}</td>
                    <td class="r">{{ $u['shift_kontrak'] }}</td>
                    <td class="r green">{{ $u['ready'] }}</td>
                    <td class="r red">{{ $u['bd'] ?: '-' }}</td>
                    <td class="r amber">{{ $u['unit']['jenis_unit'] === 'Bus' ? ($u['tidak_datang'] ?: '-') : '' }}</td>
                    <td class="r">{{ $u['belum_diisi'] ?: '-' }}</td>
                    <td class="r">{{ $u['unit']['jenis_unit'] === 'Bus' ? ($u['terlambat'] ?: '-') : '' }}</td>
                    <td class="r">{{ $u['pengganti'] ?: '-' }}</td>
                    <td class="r">{{ $u['potongan'] ? $rp($u['potongan'], 2) : '-' }}</td>
                    <td class="r"><b>{{ $rp($u['tagihan'], 2) }}</b></td>
                </tr>
            @endforeach
            <tr class="total">
                <td colspan="5">Total {{ $g['vendor']['nama'] ?? '' }}</td>
                <td class="r">{{ $g['total']['shift_kontrak'] }}</td>
                <td class="r">{{ $g['total']['ready'] }}</td>
                <td class="r">{{ $g['total']['bd'] }}</td>
                <td class="r">{{ $g['total']['tidak_datang'] }}</td>
                <td class="r">{{ $g['total']['belum_diisi'] }}</td>
                <td class="r">{{ $g['total']['terlambat'] }}</td>
                <td class="r">{{ $g['total']['pengganti'] }}</td>
                <td class="r">{{ $rp($g['total']['potongan']) }}</td>
                <td class="r">{{ $rp($g['total']['tagihan']) }}</td>
            </tr>
        </table>
        @if ($g['invoice'])
            <div class="note">
                Tagihan vendor{{ $g['invoice']['no_invoice'] ? ' (No. '.$g['invoice']['no_invoice'].')' : '' }}: <b>{{ $rp($g['invoice']['nominal']) }}</b> ·
                Hitungan PIMS: <b>{{ $rp($g['total']['tagihan']) }}</b> ·
                Selisih:
                <b class="{{ $g['invoice']['selisih'] == 0 ? 'green' : 'red' }}">{{ $g['invoice']['selisih'] == 0 ? 'sesuai' : $rp($g['invoice']['selisih']) }}</b>
                @if ($g['invoice']['catatan']) · {{ $g['invoice']['catatan'] }} @endif
            </div>
        @endif
    @endforeach

    @if (count($rekap['vendors']) > 1)
        <table class="data" style="margin-top:8px">
            <tr class="total">
                <td>TOTAL SELURUH VENDOR ({{ $t['unit'] }} unit)</td>
                <td class="r">Nilai kontrak {{ $rp($t['nilai_kontrak']) }}</td>
                <td class="r">Potongan {{ $rp($t['potongan']) }}</td>
                <td class="r">Tagihan {{ $rp($t['tagihan']) }}</td>
            </tr>
        </table>
    @endif

    <table class="sign">
        <tr>
            @foreach ($report['signers'] as $s)
                <td>
                    {{ $s['peran'] }},
                    <div class="space"></div>
                    <div class="name">{{ $s['nama'] ?: '(............................................)' }}</div>
                    <div>{{ $s['jabatan'] }}</div>
                </td>
            @endforeach
        </tr>
    </table>

    <div class="page-break"></div>
    <h2>B. TIMESHEET PER SHIFT — {{ strtoupper($report['label']) }}</h2>
    <div class="note" style="margin-bottom:4px">
        R = Ready · <span class="bd">&nbsp;BD&nbsp;</span> = Breakdown · <span class="td">&nbsp;TD&nbsp;</span> = Tidak datang (bus) ·
        <span class="q">&nbsp;?&nbsp;</span> = belum diisi · kosong = di luar kontrak.
        Bus: jam datang ditampilkan; <span class="late">merah</span> = terlambat (Shift I &gt; {{ $report['batas']['Shift I'] }}, Shift II &gt; {{ $report['batas']['Shift II'] }}). * = unit pengganti.
    </div>
    <table class="ts">
        <tr>
            <th style="width:62px">Unit</th>
            <th style="width:18px">Shift</th>
            @foreach ($report['days'] as $d)
                <th>{{ (int) substr($d, 8) }}</th>
            @endforeach
        </tr>
        @foreach ($report['timesheet'] as $row)
            @foreach (['Shift I', 'Shift II'] as $si => $shift)
                <tr>
                    @if ($si === 0)
                        <td class="u" rowspan="2"><b>{{ $row['unit']['no_unit'] }}</b><br><span class="muted">{{ $row['vendor'] }}</span></td>
                    @endif
                    <td>{{ $si === 0 ? 'I' : 'II' }}</td>
                    @foreach ($report['days'] as $d)
                        @php $c = $row['cells'][$shift][$d]; @endphp
                        <td class="{{ $c['kode'] === 'BD' ? 'bd' : ($c['kode'] === 'TD' ? 'td' : ($c['kode'] === '?' ? 'q' : '')) }}">
                            @if ($c['kode'] === 'R' && $c['jam'])
                                <span class="{{ $c['terlambat'] ? 'late' : '' }}">{{ $c['jam'] }}</span>
                            @else
                                {{ $c['kode'] }}
                            @endif{{ $c['pengganti'] ? '*' : '' }}
                        </td>
                    @endforeach
                </tr>
            @endforeach
        @endforeach
    </table>

    <h2>C. RINCIAN KEJADIAN (DASAR POTONGAN &amp; KETERLAMBATAN)</h2>
    @if (count($report['events']) === 0)
        <p class="muted">Tidak ada kejadian BD, tidak datang, keterlambatan, atau unit pengganti di periode ini.</p>
    @else
        <table class="data">
            <tr>
                <th>No</th><th>Tanggal</th><th>Shift</th><th>Vendor</th><th>No. Unit</th><th>Kejadian</th>
                <th>Jam Datang</th><th>Unit Pengganti</th><th>Keterangan</th><th>Dipotong</th>
            </tr>
            @foreach ($report['events'] as $i => $e)
                <tr>
                    <td>{{ $i + 1 }}</td>
                    <td>{{ $tgl($e['tanggal']) }}</td>
                    <td>{{ $e['shift'] }}</td>
                    <td>{{ $e['vendor'] }}</td>
                    <td><b>{{ $e['no_unit'] }}</b></td>
                    <td>{{ $e['kejadian'] }}</td>
                    <td>{{ $e['jam_datang'] ?? '-' }}</td>
                    <td>{{ $e['unit_pengganti'] ?? '-' }}</td>
                    <td>{{ $e['keterangan'] ?? '-' }}</td>
                    <td class="{{ $e['dipotong'] ? 'red' : '' }}">{{ $e['dipotong'] ? 'Ya' : 'Tidak' }}</td>
                </tr>
            @endforeach
        </table>
    @endif

    <div class="footer">Dicetak {{ $report['dicetak'] }} · PIMS - P2H &amp; Inspection Management System</div>
</body>
</html>
