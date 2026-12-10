/**
 * Gambar ringkasan harian P2H (PNG) untuk dibagikan di grup WhatsApp.
 * Tata letak dashboard mengikuti design system PIMS × MyWahana
 * (resources/css/app.css, tema terang): kartu putih berborder + shadow-1,
 * label KPI uppercase, progress bar chart-1, status pill titik + label.
 *
 * Urutan: header → strip KPI → Status Armada (ring P2H + bar bertumpuk)
 * → PA & Status Temuan → Temuan Kritis (AA) → tabel Unit BD → grid unit.
 * Digambar dengan Canvas 2D agar tidak butuh library chart/screenshot.
 */

export interface SummaryImageUnit {
    no_unit: string;
    /** 'AA' bila ada temuan kritis, 'temuan' bila ada temuan biasa */
    temuan?: 'AA' | 'temuan' | null;
    /** Belum P2H: jumlah hari berturut-turut, null = >30 hari */
    hari?: number | null;
}

export type DowntimeProgressStatus =
    | 'belum'
    | 'dikerjakan'
    | 'menunggu_part'
    | 'selesai';

export interface SummaryImageBd {
    no_unit: string;
    status: string;
    hari: number | null;
    penyebab: string | null;
    /** Status progress perbaikan (App\Enums\DowntimeProgress); null = belum */
    progress_status?: DowntimeProgressStatus | null;
    /** Catatan progress terakhir */
    progress?: string | null;
    /** Hari sejak progress terakhir diupdate; null = belum pernah */
    update_hari?: number | null;
    /** Sedang dikerjakan/menunggu part tapi tidak ada update > batas hari */
    stale?: boolean;
}

export interface SummaryImageKpi {
    label: string;
    value: string;
    /** Satuan kecil di samping angka, mis. "/ 24" */
    unit?: string;
    sub?: string;
    tone?: 'default' | 'warning' | 'danger';
    subTone?: 'muted' | 'warning' | 'danger' | 'success';
    icon: 'check' | 'clock' | 'alert' | 'x';
    /** 0–100 → progress bar 4px (seperti KpiCard) */
    progress?: number | null;
}

export interface SummaryImagePa {
    label: string;
    /** Persen 0..100, null bila tidak ada data */
    pa: number | null;
    total: number;
    bd: number;
}

export interface SummaryImageTemuan {
    open: number;
    progress: number;
    closed: number;
    overdue: number;
}

export interface SummaryImageKritis {
    no_unit: string;
    item: string | null;
    pic: string | null;
    status: 'open' | 'progress' | 'closed';
}

export interface SummaryImageCuci {
    no_unit: string;
    /** Hari sejak terakhir dicuci; null = belum ada data */
    hari: number | null;
    level: 'hijau' | 'kuning' | 'merah' | null;
}

export interface SummaryImageData {
    title: string;
    /** Baris tanggal · site */
    meta: string;
    /** Baris ringkas di bawah judul */
    caption: string;
    kpis: SummaryImageKpi[];
    sudah: SummaryImageUnit[];
    belum: SummaryImageUnit[];
    bd: SummaryImageBd[];
    /** % unit wajib yang sudah P2H */
    pct?: number | null;
    pa?: SummaryImagePa[];
    temuan?: SummaryImageTemuan;
    kritis?: SummaryImageKritis[];
    /** Kebersihan unit, urut dari paling lama belum dicuci */
    cuci?: SummaryImageCuci[];
    /** Batas hari kuning & merah */
    cuciBatas?: { kuning: number; merah: number };
    footer: string;
}

/** Token tema terang (resources/css/app.css) */
const T = {
    background: '#F7F6F2',
    card: '#FFFFFF',
    foreground: '#141414',
    muted: '#F1EEE6',
    muted2: '#FBFAF7',
    mutedForeground: '#5F5A51',
    border: '#E7E3DA',
    brand: '#F4D03F',
    brandSoft: '#FDF6D8',
    success: '#1F6B3F',
    successSoft: '#E3F3E8',
    warning: '#8A5300',
    warningSoft: '#FDF0D5',
    info: '#24508A',
    infoSoft: '#E4ECF6',
    danger: '#A3261B',
    dangerSoft: '#FBE4E1',
    riskExtreme: '#5C1410',
    chart1: '#C99A06',
    // Isi chart: versi lebih terang dari warna teks status agar terbaca di atas putih
    cSuccess: '#3E9B63',
    cWarning: '#E3A21A',
    cDanger: '#C8402F',
    cInfo: '#3A6FB5',
    cNeutral: '#C9C2B4',
    track: '#EFEBE3',
};

/** Badge status progress perbaikan BD (titik + label, seperti StatusPill) */
const PROGRESS: Record<
    DowntimeProgressStatus,
    { label: string; short: string; soft: string; fg: string; dot: string }
> = {
    belum: {
        label: 'Belum dikerjakan',
        short: 'belum',
        soft: T.dangerSoft,
        fg: T.danger,
        dot: T.cDanger,
    },
    dikerjakan: {
        label: 'Dikerjakan',
        short: 'dikerjakan',
        soft: T.infoSoft,
        fg: T.info,
        dot: T.cInfo,
    },
    menunggu_part: {
        label: 'Menunggu part',
        short: 'menunggu part',
        soft: T.warningSoft,
        fg: T.warning,
        dot: T.cWarning,
    },
    selesai: {
        label: 'Selesai perbaikan',
        short: 'selesai',
        soft: T.successSoft,
        fg: T.success,
        dot: T.cSuccess,
    },
};
const PROGRESS_ORDER: DowntimeProgressStatus[] = [
    'belum',
    'dikerjakan',
    'menunggu_part',
    'selesai',
];

const FONT =
    '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif';

const W = 1080;
const PAD = 36;
const INNER = W - PAD * 2;
const GAP = 16;
const HALF = (INNER - GAP) / 2;
const R_CARD = 20; // --radius-xl
const R_ITEM = 12; // --radius-md
const CP = 28; // padding kartu
const HEAD_TOP = 72; // tinggi area judul kartu sampai isi

const HEADER_H = 156;
const KPI_H = 150;
const FLEET_H = 248;
const PA_ROW = 58;
const TILE_H = 78;
const KRITIS_ROW = 54;
const KRITIS_MAX = 8;
const BD_ROW = 102;
const CHIP_COLS = 6;
const CHIP_H = 44;
const CHIP_GAP = 10;

const f = (size: number, weight = 500) => `${weight} ${size}px ${FONT}`;

const paColor = (v: number | null) =>
    v === null
        ? T.cNeutral
        : v >= 90
          ? T.cSuccess
          : v >= 75
            ? T.cWarning
            : T.cDanger;

export async function drawSummaryImage(
    data: SummaryImageData,
): Promise<HTMLCanvasElement> {
    await Promise.all(
        [500, 600, 700, 800].map((w) => document.fonts.load(f(20, w))),
    ).catch(() => undefined);

    const pa = data.pa ?? [];
    const tm = data.temuan ?? { open: 0, progress: 0, closed: 0, overdue: 0 };
    const kritis = data.kritis ?? [];
    const kritisShown = kritis.slice(0, KRITIS_MAX);

    const aa = data.sudah.filter((u) => u.temuan === 'AA').length;
    const temuanBiasa = data.sudah.filter((u) => u.temuan === 'temuan').length;
    const layak = data.sudah.length - aa - temuanBiasa;
    const fleet = [
        { label: 'Layak', value: layak, color: T.cSuccess },
        { label: 'Ada temuan', value: temuanBiasa, color: T.cWarning },
        { label: 'Temuan AA', value: aa, color: T.riskExtreme },
        { label: 'Belum P2H', value: data.belum.length, color: T.cNeutral },
        { label: 'BD / Tidak Ready', value: data.bd.length, color: T.cDanger },
    ];
    const fleetTotal = fleet.reduce((n, s) => n + s.value, 0);

    // Sama dengan KPI di halaman Ringkasan Harian: rata-rata tertimbang jumlah unit
    const paTotalUnit = pa.reduce((n, p) => n + p.total, 0);
    const paAvg =
        paTotalUnit > 0
            ? pa.reduce((n, p) => n + (p.pa ?? 0) * p.total, 0) / paTotalUnit
            : null;

    // ── Tinggi tiap bagian ────────────────────────────────────────────────────
    const chipRows = (n: number) => Math.max(1, Math.ceil(n / CHIP_COLS));
    const chipH = (n: number) =>
        HEAD_TOP + chipRows(n) * (CHIP_H + CHIP_GAP) - CHIP_GAP + CP;
    const paH = HEAD_TOP + 64 + Math.max(1, pa.length) * PA_ROW + CP - 12;
    const temuanH = HEAD_TOP + 30 + TILE_H * 2 + 12 + CP;
    const pairH = Math.max(paH, temuanH);
    const kritisH = kritis.length
        ? HEAD_TOP +
          kritisShown.length * KRITIS_ROW +
          (kritis.length > KRITIS_MAX ? 34 : 0) +
          CP -
          10
        : 0;
    const bdH = HEAD_TOP + 38 + Math.max(1, data.bd.length) * BD_ROW + CP - 8;
    const cuci = data.cuci ?? [];
    const cuciBatas = data.cuciBatas ?? { kuning: 7, merah: 14 };
    const cuciH = cuci.length ? chipH(cuci.length) : 0;

    const height =
        PAD +
        HEADER_H +
        GAP +
        KPI_H +
        GAP +
        FLEET_H +
        GAP +
        pairH +
        GAP +
        (kritisH ? kritisH + GAP : 0) +
        bdH +
        GAP +
        (cuciH ? cuciH + GAP : 0) +
        chipH(data.belum.length) +
        GAP +
        chipH(data.sudah.length) +
        18 +
        64 +
        PAD;

    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = W * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale, scale);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = T.background;
    ctx.fillRect(0, 0, W, height);

    let y = PAD;

    // ── Header ────────────────────────────────────────────────────────────────
    {
        ctx.fillStyle = T.foreground;
        rr(ctx, PAD, y, INNER, HEADER_H, R_CARD);
        ctx.fill();

        // Garis brand tipis di bawah header
        ctx.save();
        rr(ctx, PAD, y, INNER, HEADER_H, R_CARD);
        ctx.clip();
        ctx.fillStyle = T.brand;
        ctx.fillRect(PAD, y + HEADER_H - 5, INNER, 5);
        ctx.restore();

        const x = PAD + 36;
        const max = INNER - 72;
        ctx.font = f(13, 800);
        const eyebrow = spaced('LAPORAN HARIAN P2H');
        const ew = ctx.measureText(eyebrow).width + 24;
        ctx.fillStyle = T.brand;
        rr(ctx, x, y + 26, ew, 28, 14);
        ctx.fill();
        ctx.fillStyle = T.foreground;
        ctx.fillText(eyebrow, x + 12, y + 41);

        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.font = f(16, 600);
        ctx.fillText(
            fit(ctx, data.meta, max - ew - 24),
            PAD + INNER - 36,
            y + 41,
        );
        ctx.textAlign = 'left';

        ctx.fillStyle = '#FFFFFF';
        ctx.font = f(38, 800);
        ctx.fillText(fit(ctx, data.title, max), x, y + 88);
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.font = f(17, 500);
        ctx.fillText(fit(ctx, data.caption, max), x, y + 124);
        y += HEADER_H + GAP;
    }

    // ── Strip KPI (satu kartu, kolom dipisah garis) ───────────────────────────
    {
        panel(ctx, PAD, y, INNER, KPI_H);
        const n = data.kpis.length;
        const cw = INNER / n;
        data.kpis.forEach((k, i) => {
            const x = PAD + i * cw;

            if (i > 0) {
                ctx.fillStyle = T.border;
                ctx.fillRect(x, y + 24, 1, KPI_H - 48);
            }

            const px = x + CP;
            const [iconBg, iconFg] = {
                check: [T.brandSoft, T.foreground],
                clock: [T.warningSoft, T.warning],
                x: [T.dangerSoft, T.danger],
                alert: [T.muted, T.foreground],
            }[k.icon];
            ctx.fillStyle = iconBg;
            rr(ctx, px, y + 24, 30, 30, 10);
            ctx.fill();
            drawIcon(ctx, k.icon, px + 15, y + 39, iconFg, 0.8);

            ctx.fillStyle = T.mutedForeground;
            ctx.font = f(12, 800);
            ctx.fillText(
                fit(ctx, spaced(k.label.toUpperCase()), cw - CP * 2 - 40),
                px + 40,
                y + 39,
            );

            ctx.fillStyle =
                k.tone === 'danger'
                    ? T.danger
                    : k.tone === 'warning'
                      ? T.warning
                      : T.foreground;
            ctx.font = f(38, 800);
            ctx.textBaseline = 'alphabetic';
            ctx.fillText(k.value, px, y + 100);

            if (k.unit) {
                const vw = ctx.measureText(k.value).width;
                ctx.fillStyle = T.mutedForeground;
                ctx.font = f(19, 600);
                ctx.fillText(k.unit, px + vw + 5, y + 100);
            }

            ctx.textBaseline = 'middle';

            if (k.progress !== undefined && k.progress !== null) {
                hbar(
                    ctx,
                    px,
                    y + 112,
                    cw - CP * 2,
                    4,
                    k.progress / 100,
                    T.chart1,
                );
            }

            if (k.sub) {
                const st = k.subTone ?? 'muted';
                ctx.fillStyle = {
                    muted: T.mutedForeground,
                    warning: T.warning,
                    danger: T.danger,
                    success: T.success,
                }[st];
                ctx.font = f(14, st === 'muted' ? 500 : 700);
                ctx.fillText(fit(ctx, k.sub, cw - CP * 2), px, y + 130);
            }
        });
        y += KPI_H + GAP;
    }

    // ── Status Armada: ring P2H + bar bertumpuk seluruh unit ──────────────────
    {
        panel(ctx, PAD, y, INNER, FLEET_H);
        const r = 72;
        const cx = PAD + CP + r + 8;
        const cy = y + FLEET_H / 2;
        const pct = data.pct ?? null;
        ring(ctx, cx, cy, r, 14, T.track, 1);

        if (pct !== null && pct > 0) {
            ring(ctx, cx, cy, r, 14, T.chart1, Math.min(1, pct / 100));
        }

        ctx.textAlign = 'center';
        ctx.fillStyle = T.foreground;
        ctx.font = f(32, 800);
        ctx.fillText(pct === null ? '—' : `${Math.round(pct)}%`, cx, cy - 6);
        ctx.fillStyle = T.mutedForeground;
        ctx.font = f(11, 800);
        ctx.fillText(spaced('P2H MASUK'), cx, cy + 22);
        ctx.textAlign = 'left';

        const x0 = cx + r + 44;
        const w0 = PAD + INNER - CP - x0;
        sectionHead(
            ctx,
            x0,
            y,
            w0,
            'Status Armada',
            `${fleetTotal} unit aktif`,
        );

        // Bar bertumpuk 100%
        const by = y + HEAD_TOP + 4;
        const bh = 26;
        ctx.save();
        rr(ctx, x0, by, w0, bh, 8);
        ctx.clip();
        ctx.fillStyle = T.track;
        ctx.fillRect(x0, by, w0, bh);
        let sx = x0;
        fleet.forEach((s) => {
            if (!fleetTotal || !s.value) {
                return;
            }

            const sw = (s.value / fleetTotal) * w0;
            ctx.fillStyle = s.color;
            ctx.fillRect(sx, by, sw, bh);
            // Celah putih antar segmen
            ctx.fillStyle = T.card;
            ctx.fillRect(sx + sw - 1, by, 2, bh);
            sx += sw;
        });
        ctx.restore();

        // Legenda angka
        const colW = w0 / fleet.length;
        fleet.forEach((s, i) => {
            const lx = x0 + i * colW;
            const ly = by + bh + 30;
            ctx.fillStyle = s.color;
            rr(ctx, lx, ly - 5, 10, 10, 3);
            ctx.fill();
            ctx.fillStyle = T.mutedForeground;
            ctx.font = f(13, 600);
            ctx.fillText(fit(ctx, s.label, colW - 22), lx + 16, ly);

            ctx.fillStyle = T.foreground;
            ctx.font = f(26, 800);
            ctx.textBaseline = 'alphabetic';
            ctx.fillText(String(s.value), lx, ly + 44);
            const vw = ctx.measureText(String(s.value)).width;
            ctx.fillStyle = T.mutedForeground;
            ctx.font = f(13, 600);
            ctx.fillText(
                fleetTotal
                    ? `${Math.round((s.value / fleetTotal) * 100)}%`
                    : '–',
                lx + vw + 6,
                ly + 44,
            );
            ctx.textBaseline = 'middle';
        });
        y += FLEET_H + GAP;
    }

    // ── PA per jenis & Status Temuan ─────────────────────────────────────────
    {
        const x = PAD;
        panel(ctx, x, y, HALF, pairH);
        sectionHead(
            ctx,
            x + CP,
            y,
            HALF - CP * 2,
            'Physical Availability',
            'per jenis unit',
        );

        let ry = y + HEAD_TOP;
        ctx.fillStyle = paAvg === null ? T.mutedForeground : T.foreground;
        ctx.font = f(36, 800);
        ctx.textBaseline = 'alphabetic';
        const avgText = paAvg === null ? '—' : `${formatNum(paAvg)}%`;
        ctx.fillText(avgText, x + CP, ry + 30);
        const aw = ctx.measureText(avgText).width;
        ctx.fillStyle = T.mutedForeground;
        ctx.font = f(14, 500);
        ctx.fillText('rata-rata armada', x + CP + aw + 10, ry + 30);
        ctx.textBaseline = 'middle';
        ry += 64;

        if (pa.length === 0) {
            emptyText(ctx, 'Belum ada data PA', x + CP, ry + 10);
        }

        pa.forEach((p) => {
            const val = p.pa === null ? '—' : `${formatNum(p.pa)}%`;
            ctx.fillStyle = T.foreground;
            ctx.font = f(15, 700);
            ctx.fillText(fit(ctx, p.label, HALF - CP * 2 - 160), x + CP, ry);
            ctx.textAlign = 'right';
            ctx.font = f(15, 800);
            ctx.fillText(val, x + HALF - CP, ry);
            const vw = ctx.measureText(val).width;
            ctx.fillStyle = T.mutedForeground;
            ctx.font = f(13, 500);
            ctx.fillText(
                `${p.total} unit · ${p.bd} BD`,
                x + HALF - CP - vw - 12,
                ry,
            );
            ctx.textAlign = 'left';
            hbar(
                ctx,
                x + CP,
                ry + 16,
                HALF - CP * 2,
                8,
                (p.pa ?? 0) / 100,
                paColor(p.pa),
            );
            ry += PA_ROW;
        });
    }
    {
        const x = PAD + HALF + GAP;
        const total = tm.open + tm.progress + tm.closed;
        panel(ctx, x, y, HALF, pairH);
        sectionHead(
            ctx,
            x + CP,
            y,
            HALF - CP * 2,
            'Status Temuan',
            `${total} temuan`,
        );

        const bw = HALF - CP * 2;
        const by = y + HEAD_TOP;
        ctx.save();
        rr(ctx, x + CP, by, bw, 12, 6);
        ctx.clip();
        ctx.fillStyle = T.track;
        ctx.fillRect(x + CP, by, bw, 12);
        let sx = x + CP;
        const segs: [number, string][] = [
            [tm.open, T.cDanger],
            [tm.progress, T.cWarning],
            [tm.closed, T.cSuccess],
        ];
        segs.forEach(([v, c]) => {
            if (!total || !v) {
                return;
            }

            const sw = (v / total) * bw;
            ctx.fillStyle = c;
            ctx.fillRect(sx, by, sw, 12);
            ctx.fillStyle = T.card;
            ctx.fillRect(sx + sw - 1, by, 2, 12);
            sx += sw;
        });
        ctx.restore();

        const tiles = [
            { label: 'Open', value: tm.open, dot: T.cDanger, fg: T.foreground },
            {
                label: 'Progress',
                value: tm.progress,
                dot: T.cWarning,
                fg: T.foreground,
            },
            {
                label: 'Closed',
                value: tm.closed,
                dot: T.cSuccess,
                fg: T.foreground,
            },
            {
                label: 'Overdue',
                value: tm.overdue,
                dot: T.riskExtreme,
                fg: tm.overdue > 0 ? T.danger : T.foreground,
            },
        ];
        const tw = (bw - 12) / 2;
        tiles.forEach((t, i) => {
            const tx = x + CP + (i % 2) * (tw + 12);
            const ty = by + 30 + Math.floor(i / 2) * (TILE_H + 12);
            ctx.fillStyle = T.muted2;
            rr(ctx, tx, ty, tw, TILE_H, R_ITEM);
            ctx.fill();
            ctx.strokeStyle = T.border;
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = t.dot;
            ctx.beginPath();
            ctx.arc(tx + 20, ty + 24, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = T.mutedForeground;
            ctx.font = f(12, 800);
            ctx.fillText(spaced(t.label.toUpperCase()), tx + 32, ty + 24);
            ctx.fillStyle = t.fg;
            ctx.font = f(28, 800);
            ctx.textBaseline = 'alphabetic';
            ctx.fillText(String(t.value), tx + 16, ty + 64);
            ctx.textBaseline = 'middle';
        });
    }
    y += pairH + GAP;

    // ── Temuan Kritis (AA) ────────────────────────────────────────────────────
    if (kritisH) {
        panel(ctx, PAD, y, INNER, kritisH);
        sectionHead(
            ctx,
            PAD + CP,
            y,
            INNER - CP * 2,
            'Temuan Kritis (AA)',
            `${kritis.length} temuan perlu tindakan segera`,
            T.danger,
        );
        let ry = y + HEAD_TOP - 6;
        const bx = PAD + CP;
        const bw = INNER - CP * 2;
        const statusMeta = {
            open: {
                label: 'Open',
                soft: T.dangerSoft,
                fg: T.danger,
                dot: T.cDanger,
            },
            progress: {
                label: 'Progress',
                soft: T.warningSoft,
                fg: T.warning,
                dot: T.cWarning,
            },
            closed: {
                label: 'Closed',
                soft: T.successSoft,
                fg: T.success,
                dot: T.cSuccess,
            },
        };
        kritisShown.forEach((k, i) => {
            const mid = ry + KRITIS_ROW / 2;

            if (i > 0) {
                ctx.fillStyle = T.border;
                ctx.fillRect(bx, ry, bw, 1);
            }

            ctx.fillStyle = T.riskExtreme;
            rr(ctx, bx, mid - 13, 4, 26, 2);
            ctx.fill();
            ctx.fillStyle = T.foreground;
            ctx.font = f(17, 800);
            ctx.fillText(fit(ctx, k.no_unit, 150), bx + 18, mid);

            const st = statusMeta[k.status];
            ctx.font = f(13, 700);
            const sw = ctx.measureText(st.label).width + 38;
            const sx = bx + bw - sw;
            softPill(ctx, sx, mid, st.label, st.soft, st.fg, st.dot);

            ctx.textAlign = 'right';
            ctx.fillStyle = T.mutedForeground;
            ctx.font = f(14, 500);
            ctx.fillText(
                fit(ctx, k.pic ? `PIC ${k.pic}` : 'PIC belum ditunjuk', 200),
                sx - 16,
                mid,
            );
            ctx.textAlign = 'left';

            ctx.fillStyle = T.foreground;
            ctx.font = f(15, 600);
            ctx.fillText(
                fit(
                    ctx,
                    k.item || 'Item tidak diisi',
                    sx - 16 - 210 - (bx + 190),
                ),
                bx + 190,
                mid,
            );
            ry += KRITIS_ROW;
        });

        if (kritis.length > KRITIS_MAX) {
            emptyText(
                ctx,
                `+${kritis.length - KRITIS_MAX} temuan kritis lainnya`,
                bx,
                ry + 14,
            );
        }

        y += kritisH + GAP;
    }

    // ── Tabel Unit BD / Tidak Ready ──────────────────────────────────────────
    {
        panel(ctx, PAD, y, INNER, bdH);
        sectionHead(
            ctx,
            PAD + CP,
            y,
            INNER - CP * 2,
            'Unit BD / Tidak Ready',
            `${data.bd.length} unit · urut dari BD terlama`,
        );

        // Rekap status progress di kanan judul
        let rx = PAD + INNER - CP;
        [...PROGRESS_ORDER].reverse().forEach((k) => {
            const n = data.bd.filter(
                (b) => (b.progress_status ?? 'belum') === k,
            ).length;

            if (!n) {
                return;
            }

            const m = PROGRESS[k];
            const label = `${n} ${m.short}`;
            ctx.font = f(13, 700);
            const w = ctx.measureText(label).width + 38;
            softPill(ctx, rx - w, y + 40, label, m.soft, m.fg, m.dot);
            rx -= w + 8;
        });

        const tx = PAD + CP;
        const tw = INNER - CP * 2;
        const col1 = tx + 16;
        const col2 = tx + 200;
        const col3 = tx + tw - 280;
        let ry = y + HEAD_TOP - 6;

        // Kepala tabel
        ctx.fillStyle = T.muted2;
        rr(ctx, tx, ry, tw, 34, 10);
        ctx.fill();
        ctx.fillStyle = T.mutedForeground;
        ctx.font = f(11, 800);
        ctx.fillText(spaced('UNIT'), col1, ry + 17);
        ctx.fillText(spaced('DETAIL & PROGRESS'), col2, ry + 17);
        ctx.fillText(spaced('LAMA BD'), col3, ry + 17);
        ry += 38;

        if (data.bd.length === 0) {
            emptyText(ctx, 'Tidak ada unit BD', col1, ry + 30);
        }

        const maxHari = Math.max(1, ...data.bd.map((b) => b.hari ?? 30));
        data.bd.forEach((b, i) => {
            if (i > 0) {
                ctx.fillStyle = T.border;
                ctx.fillRect(tx, ry, tw, 1);
            }

            const meta = PROGRESS[b.progress_status ?? 'belum'];

            // Kolom unit
            ctx.fillStyle = T.foreground;
            ctx.font = f(18, 800);
            ctx.fillText(fit(ctx, b.no_unit, col2 - col1 - 16), col1, ry + 28);
            ctx.font = f(13, 700);
            softPill(
                ctx,
                col1,
                ry + 60,
                fit(ctx, b.status, 120),
                T.dangerSoft,
                T.danger,
                T.cDanger,
            );

            // Kolom detail & progress
            const dw = col3 - col2 - 24;
            let px = col2;
            px +=
                softPill(
                    ctx,
                    px,
                    ry + 28,
                    meta.label,
                    meta.soft,
                    meta.fg,
                    meta.dot,
                ) + 8;

            if (b.stale) {
                softPill(
                    ctx,
                    px,
                    ry + 28,
                    b.update_hari === null || b.update_hari === undefined
                        ? 'Tidak ada update'
                        : `Tidak ada update ${b.update_hari} hari`,
                    T.card,
                    T.danger,
                    null,
                    T.danger,
                );
            }

            ctx.fillStyle = T.mutedForeground;
            ctx.font = f(14, 500);
            ctx.fillText(
                fit(ctx, b.penyebab || 'Penyebab belum diisi', dw),
                col2,
                ry + 58,
            );

            const upd =
                b.update_hari === null || b.update_hari === undefined
                    ? ''
                    : b.update_hari === 0
                      ? ' · update hari ini'
                      : ` · update ${b.update_hari} hari lalu`;
            ctx.fillStyle = b.progress ? T.foreground : T.mutedForeground;
            ctx.font = f(14, b.progress ? 600 : 500);
            ctx.fillText(
                fit(
                    ctx,
                    (b.progress || 'Belum ada catatan progress') + upd,
                    dw,
                ),
                col2,
                ry + 82,
            );

            // Kolom lama BD
            const hari = b.hari ?? maxHari;
            const color =
                b.hari === null || b.hari >= 7
                    ? T.riskExtreme
                    : b.hari >= 3
                      ? T.cDanger
                      : T.cWarning;
            ctx.fillStyle =
                b.hari !== null && b.hari < 3 ? T.foreground : T.danger;
            ctx.font = f(22, 800);
            ctx.textBaseline = 'alphabetic';
            const dayText =
                b.hari === null
                    ? '>30'
                    : b.hari === 0
                      ? 'Baru'
                      : String(b.hari);
            ctx.fillText(dayText, col3, ry + 36);

            if (b.hari !== 0) {
                const dw2 = ctx.measureText(dayText).width;
                ctx.fillStyle = T.mutedForeground;
                ctx.font = f(13, 600);
                ctx.fillText('hari', col3 + dw2 + 5, ry + 36);
            }

            ctx.textBaseline = 'middle';
            hbar(
                ctx,
                col3,
                ry + 54,
                tx + tw - col3 - 8,
                8,
                Math.max(0.03, hari / maxHari),
                color,
            );
            ry += BD_ROW;
        });
        y += bdH + GAP;
    }

    // ── Kebersihan unit: hari sejak terakhir dicuci ──────────────────────────
    if (cuciH) {
        panel(ctx, PAD, y, INNER, cuciH);
        sectionHead(
            ctx,
            PAD + CP,
            y,
            INNER - CP * 2,
            'Kebersihan Unit',
            `Hari sejak terakhir dicuci · kuning ≥ ${cuciBatas.kuning} hari, merah ≥ ${cuciBatas.merah} hari`,
        );

        const tone = {
            merah: {
                soft: T.dangerSoft,
                fg: T.danger,
                dot: T.cDanger,
                label: 'perlu dicuci',
            },
            kuning: {
                soft: T.warningSoft,
                fg: T.warning,
                dot: T.cWarning,
                label: 'segera dicuci',
            },
            hijau: {
                soft: T.successSoft,
                fg: T.success,
                dot: T.cSuccess,
                label: 'bersih',
            },
            none: {
                soft: T.muted,
                fg: T.mutedForeground,
                dot: T.cNeutral,
                label: 'belum ada data',
            },
        };

        // Rekap di kanan judul
        let rx = PAD + INNER - CP;
        (['none', 'hijau', 'kuning', 'merah'] as const).forEach((k) => {
            const n = cuci.filter((c) => (c.level ?? 'none') === k).length;

            if (!n) {
                return;
            }

            const label = `${n} ${tone[k].label}`;
            ctx.font = f(13, 700);
            const w = ctx.measureText(label).width + 38;
            softPill(
                ctx,
                rx - w,
                y + 40,
                label,
                tone[k].soft,
                tone[k].fg,
                tone[k].dot,
            );
            rx -= w + 8;
        });

        const cw = (INNER - CP * 2 - CHIP_GAP * (CHIP_COLS - 1)) / CHIP_COLS;
        const gy = y + HEAD_TOP - 4;
        cuci.forEach((c, i) => {
            const t = tone[c.level ?? 'none'];
            const cx = PAD + CP + (i % CHIP_COLS) * (cw + CHIP_GAP);
            const cy = gy + Math.floor(i / CHIP_COLS) * (CHIP_H + CHIP_GAP);
            const mid = cy + CHIP_H / 2;
            const tag =
                c.hari === null
                    ? '–'
                    : c.hari === 0
                      ? 'hari ini'
                      : `${c.hari} hr`;

            ctx.fillStyle = c.level === 'hijau' ? T.card : t.soft;
            rr(ctx, cx, cy, cw, CHIP_H, R_ITEM);
            ctx.fill();
            ctx.strokeStyle = c.level === 'hijau' ? T.border : t.soft;
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = t.dot;
            ctx.beginPath();
            ctx.arc(cx + 18, mid, 5, 0, Math.PI * 2);
            ctx.fill();

            ctx.font = f(12, 800);
            const tw = ctx.measureText(tag).width;
            ctx.fillStyle = t.fg;
            ctx.fillText(tag, cx + cw - 12 - tw, mid);

            ctx.fillStyle = T.foreground;
            ctx.font = f(15, 700);
            ctx.fillText(fit(ctx, c.no_unit, cw - 42 - tw - 14), cx + 30, mid);
        });
        y += cuciH + GAP;
    }

    // ── Grid unit Belum / Sudah P2H ──────────────────────────────────────────
    const chipW = (INNER - CP * 2 - CHIP_GAP * (CHIP_COLS - 1)) / CHIP_COLS;
    const chips = (
        title: string,
        sub: string,
        units: SummaryImageUnit[],
        kind: 'sudah' | 'belum',
    ) => {
        const h = chipH(units.length);
        panel(ctx, PAD, y, INNER, h);
        sectionHead(ctx, PAD + CP, y, INNER - CP * 2, title, sub);
        const gy = y + HEAD_TOP - 4;

        if (units.length === 0) {
            emptyText(
                ctx,
                kind === 'belum'
                    ? 'Semua unit sudah P2H'
                    : 'Belum ada unit yang P2H',
                PAD + CP,
                gy + CHIP_H / 2,
            );
        }

        units.forEach((u, i) => {
            const cx = PAD + CP + (i % CHIP_COLS) * (chipW + CHIP_GAP);
            const cy = gy + Math.floor(i / CHIP_COLS) * (CHIP_H + CHIP_GAP);
            const mid = cy + CHIP_H / 2;
            let dot = T.cSuccess;
            let bg = T.card;
            let stroke = T.border;
            let tag: string | null = null;

            if (kind === 'sudah' && u.temuan === 'AA') {
                dot = T.riskExtreme;
                bg = T.dangerSoft;
                stroke = T.dangerSoft;
            } else if (kind === 'sudah' && u.temuan) {
                dot = T.cWarning;
            } else if (kind === 'belum') {
                const lama = u.hari === null || (u.hari ?? 1) >= 2;
                dot = lama ? T.cDanger : T.cNeutral;
                tag = lama
                    ? u.hari === null
                        ? '>30 hr'
                        : `${u.hari} hr`
                    : null;
            }

            ctx.fillStyle = bg;
            rr(ctx, cx, cy, chipW, CHIP_H, R_ITEM);
            ctx.fill();
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = dot;
            ctx.beginPath();
            ctx.arc(cx + 18, mid, 5, 0, Math.PI * 2);
            ctx.fill();

            let rightW = 0;

            if (tag) {
                ctx.font = f(12, 800);
                const tagW = ctx.measureText(tag).width;
                ctx.fillStyle = T.danger;
                ctx.fillText(tag, cx + chipW - 12 - tagW, mid);
                rightW = tagW + 14;
            }

            ctx.fillStyle = T.foreground;
            ctx.font = f(15, 700);
            ctx.fillText(
                fit(ctx, u.no_unit, chipW - 42 - rightW),
                cx + 30,
                mid,
            );
        });
        y += h + GAP;
    };

    chips(
        'Belum P2H',
        `${data.belum.length} unit · angka = hari berturut-turut belum P2H`,
        data.belum,
        'belum',
    );
    chips('Sudah P2H', `${data.sudah.length} unit`, data.sudah, 'sudah');

    // ── Legenda & footer ──────────────────────────────────────────────────────
    y += 2;
    let lx = PAD + 4;
    [
        { label: 'Layak', color: T.cSuccess },
        { label: 'Ada temuan', color: T.cWarning },
        { label: 'Temuan AA', color: T.riskExtreme },
        { label: 'BD / belum P2H ≥ 2 hari', color: T.cDanger },
        { label: 'Belum P2H', color: T.cNeutral },
    ].forEach((item) => {
        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.arc(lx + 5, y + 12, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = T.mutedForeground;
        ctx.font = f(14, 500);
        ctx.fillText(item.label, lx + 16, y + 12);
        lx += 16 + ctx.measureText(item.label).width + 24;
    });
    ctx.fillStyle = T.mutedForeground;
    ctx.font = f(13, 500);
    ctx.fillText(fit(ctx, data.footer, INNER), PAD + 4, y + 44);

    return canvas;
}

/** Kartu design system: bg-card + border + shadow-1 */
function panel(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
) {
    ctx.save();
    ctx.shadowColor = 'rgba(20,20,20,0.05)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
    ctx.fillStyle = T.card;
    rr(ctx, x, y, w, h, R_CARD);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = T.border;
    ctx.lineWidth = 1;
    rr(ctx, x + 0.5, y + 0.5, w - 1, h - 1, R_CARD);
    ctx.stroke();
}

/** Judul kartu + keterangan kecil di bawahnya */
function sectionHead(
    ctx: CanvasRenderingContext2D,
    x: number,
    top: number,
    w: number,
    title: string,
    sub?: string,
    color: string = T.foreground,
) {
    ctx.fillStyle = color;
    ctx.font = f(19, 800);
    ctx.fillText(fit(ctx, title, w), x, top + 32);

    if (sub) {
        ctx.fillStyle = T.mutedForeground;
        ctx.font = f(13, 500);
        ctx.fillText(fit(ctx, sub, w), x, top + 54);
    }
}

function ring(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    th: number,
    color: string,
    frac: number,
) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = th;
    ctx.lineCap = frac < 1 ? 'round' : 'butt';
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    ctx.stroke();
    ctx.restore();
}

function hbar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    frac: number,
    color: string,
) {
    ctx.fillStyle = T.track;
    rr(ctx, x, y, w, h, h / 2);
    ctx.fill();

    if (frac > 0) {
        ctx.fillStyle = color;
        rr(ctx, x, y, Math.max(h, w * Math.min(1, frac)), h, h / 2);
        ctx.fill();
    }
}

function emptyText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    mid: number,
) {
    ctx.fillStyle = T.mutedForeground;
    ctx.font = f(15, 500);
    ctx.fillText(text, x, mid);
}

/** Pill lembut: titik warna + label (StatusPill), garis tepi opsional; mengembalikan lebarnya. */
function softPill(
    ctx: CanvasRenderingContext2D,
    x: number,
    mid: number,
    label: string,
    bg: string,
    fg: string,
    dot: string | null,
    stroke?: string,
): number {
    ctx.font = f(13, 700);
    const pad = dot ? 26 : 12;
    const w = ctx.measureText(label).width + pad + 12;
    ctx.fillStyle = bg;
    rr(ctx, x, mid - 13, w, 26, 13);
    ctx.fill();

    if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.2;
        ctx.stroke();
    }

    if (dot) {
        ctx.fillStyle = dot;
        ctx.beginPath();
        ctx.arc(x + 14, mid, 4.5, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.fillStyle = fg;
    ctx.fillText(label, x + pad, mid + 1);

    return w;
}

function formatNum(v: number): string {
    return v.toLocaleString('id-ID', { maximumFractionDigits: 1 });
}

/**
 * Bagikan gambar + caption ringkas lewat menu share (HP); WhatsApp memakai
 * `text` sebagai caption gambar. Bila share file tidak didukung (laptop),
 * mengembalikan `fallback` agar pemanggil mengunduh gambar.
 * Saat share didukung, caption juga
 * disalin ke clipboard karena sebagian aplikasi mengabaikan teks.
 */
export async function shareSummaryImage(
    canvas: HTMLCanvasElement,
    filename: string,
    caption?: string,
): Promise<
    | { status: 'shared' | 'cancelled' }
    | { status: 'fallback'; blob: Blob; filename: string }
> {
    const blob = await new Promise<Blob | null>((r) =>
        canvas.toBlob(r, 'image/png'),
    );

    if (!blob) {
        throw new Error('Gagal membuat gambar');
    }

    const file = new File([blob], filename, { type: 'image/png' });

    // Menu bagikan hanya di HP/tablet; Windows/Mac juga punya share sheet,
    // tapi di laptop gambar cukup diunduh.
    if (isMobileDevice() && navigator.canShare?.({ files: [file] })) {
        if (caption) {
            await navigator.clipboard
                ?.writeText(caption)
                .catch(() => undefined);
        }

        try {
            await navigator.share(
                caption ? { files: [file], text: caption } : { files: [file] },
            );

            return { status: 'shared' };
        } catch (e) {
            if ((e as DOMException).name === 'AbortError') {
                return { status: 'cancelled' };
            }
            // Share gagal karena alasan lain → dialog cadangan
        }
    }

    // Laptop/desktop: pemanggil menampilkan dialog salin & kirim
    return { status: 'fallback', blob, filename };
}

function isMobileDevice(): boolean {
    const uaData = (navigator as Navigator & {
        userAgentData?: { mobile?: boolean };
    }).userAgentData;

    if (uaData?.mobile) {
        return true;
    }

    const ua = navigator.userAgent;

    // iPadOS melaporkan diri sebagai Macintosh; bedakan lewat layar sentuh
    return (
        /Android|iPhone|iPad|iPod|Mobile/i.test(ua) ||
        (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
    );
}

/** Unduh blob sebagai file. */
export function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Salin teks; cadangan execCommand untuk halaman non-HTTPS. */
export async function copyText(text: string): Promise<boolean> {
    if (window.isSecureContext && navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(text);

            return true;
        } catch {
            // lanjut ke cadangan
        }
    }

    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();

    try {
        return document.execCommand('copy');
    } catch {
        return false;
    } finally {
        ta.remove();
    }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function rr(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number | number[],
) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
}

/** Ikon garis sederhana bergaya lucide (check, clock, alert-triangle, x). */
function drawIcon(
    ctx: CanvasRenderingContext2D,
    name: SummaryImageKpi['icon'],
    cx: number,
    cy: number,
    color: string,
    scale = 1,
) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();

    if (name === 'check') {
        ctx.moveTo(cx - 8, cy);
        ctx.lineTo(cx - 2.5, cy + 6);
        ctx.lineTo(cx + 9, cy - 7);
    } else if (name === 'x') {
        ctx.moveTo(cx - 7, cy - 7);
        ctx.lineTo(cx + 7, cy + 7);
        ctx.moveTo(cx + 7, cy - 7);
        ctx.lineTo(cx - 7, cy + 7);
    } else if (name === 'clock') {
        ctx.arc(cx, cy, 10, 0, Math.PI * 2);
        ctx.moveTo(cx, cy - 6);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + 5, cy + 3);
    } else {
        ctx.moveTo(cx, cy - 10);
        ctx.lineTo(cx + 11, cy + 9);
        ctx.lineTo(cx - 11, cy + 9);
        ctx.closePath();
        ctx.moveTo(cx, cy - 3);
        ctx.lineTo(cx, cy + 2);
        ctx.moveTo(cx, cy + 5.5);
        ctx.lineTo(cx, cy + 5.6);
    }

    ctx.stroke();
    ctx.restore();
}

/** Meniru tracking-[0.06em] label KPI dengan hair space antar huruf. */
function spaced(text: string): string {
    return text.split('').join(' ');
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
    if (ctx.measureText(text).width <= max) {
        return text;
    }

    let t = text;

    while (t.length > 1 && ctx.measureText(`${t}…`).width > max) {
        t = t.slice(0, -1);
    }

    return `${t}…`;
}
