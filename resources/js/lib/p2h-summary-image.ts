/**
 * Gambar ringkasan harian P2H (PNG) untuk dibagikan di grup WhatsApp.
 * Tata letak dashboard padat (tema terang MyWahana, resources/css/app.css):
 * header gelap + ring % P2H, baris KPI, donut cakupan & kondisi unit,
 * bar PA per jenis & status temuan, daftar temuan kritis (AA),
 * bar lama BD per unit, lalu grid unit Belum / Sudah P2H.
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

export interface SummaryImageData {
    title: string;
    /** Baris kecil di atas judul: tanggal · site */
    meta: string;
    /** Baris di bawah judul */
    caption: string;
    kpis: SummaryImageKpi[];
    sudah: SummaryImageUnit[];
    belum: SummaryImageUnit[];
    bd: SummaryImageBd[];
    /** % unit wajib yang sudah P2H (ring di header) */
    pct?: number | null;
    pa?: SummaryImagePa[];
    temuan?: SummaryImageTemuan;
    kritis?: SummaryImageKritis[];
    footer: string;
}

/** Token tema terang MyWahana (resources/css/app.css) + warna chart */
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
    danger: '#A3261B',
    dangerSoft: '#FBE4E1',
    // Isi chart (lebih terang dari teks agar kontras di atas putih)
    cSuccess: '#3E9B63',
    cWarning: '#E3A21A',
    cDanger: '#C8402F',
    cCritical: '#7A1C14',
    cNeutral: '#B9B2A3',
    track: '#EFEBE3',
    info: '#1D4F91',
    infoSoft: '#E3ECF8',
    cInfo: '#3A78C9',
};

/** Warna & label badge status progress perbaikan BD */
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
const PAD = 32;
const INNER = W - PAD * 2;
const GAP = 16;
const HALF = (INNER - GAP) / 2;
const R_CARD = 24;
const R_ITEM = 12;
const CP = 26; // padding dalam kartu
const HEAD_H = 176;
const KPI_H = 128;
const DONUT_H = 290;
const TITLE_H = 66; // tinggi judul kartu sampai isi
const CHIP_COLS = 6;
const CHIP_H = 46;
const CHIP_GAP = 10;
const BD_ROW = 104;
const KRITIS_ROW = 56;
const KRITIS_MAX = 8;
const PA_ROW = 72;

const f = (size: number, weight = 500) => `${weight} ${size}px ${FONT}`;

const paColor = (v: number | null) =>
    v === null
        ? T.cNeutral
        : v >= 90
          ? T.cSuccess
          : v >= 75
            ? T.cWarning
            : T.cDanger;
const paText = (v: number | null) =>
    v === null
        ? T.mutedForeground
        : v >= 90
          ? T.success
          : v >= 75
            ? T.warning
            : T.danger;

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

    const chipRows = (n: number) => Math.max(1, Math.ceil(n / CHIP_COLS));
    const chipSectionH = (n: number) =>
        TITLE_H + chipRows(n) * (CHIP_H + CHIP_GAP) - CHIP_GAP + CP;
    const barsH = Math.max(
        TITLE_H + Math.max(1, pa.length) * PA_ROW + CP - 10,
        TITLE_H + 4 * 50 + CP - 10,
    );
    const kritisH =
        kritis.length > 0
            ? TITLE_H +
              kritisShown.length * KRITIS_ROW +
              (kritis.length > KRITIS_MAX ? 36 : 0) +
              CP -
              8
            : 0;
    const bdH = TITLE_H + Math.max(1, data.bd.length) * BD_ROW + CP - 10;

    const height =
        PAD +
        HEAD_H +
        GAP +
        KPI_H +
        GAP +
        DONUT_H +
        GAP +
        barsH +
        GAP +
        (kritisH ? kritisH + GAP : 0) +
        bdH +
        GAP +
        chipSectionH(data.belum.length) +
        GAP +
        chipSectionH(data.sudah.length) +
        6 +
        70 +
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

    // ── Header gelap + ring % P2H ────────────────────────────────────────────
    let y = PAD;
    ctx.fillStyle = T.foreground;
    rr(ctx, PAD, y, INNER, HEAD_H, R_CARD);
    ctx.fill();
    ctx.fillStyle = T.brand; // aksen brand
    rr(ctx, PAD + CP + 4, y + 30, 6, HEAD_H - 60, 3);
    ctx.fill();

    const ringR = 58;
    const ringCx = PAD + INNER - CP - ringR - 8;
    const ringCy = y + HEAD_H / 2;
    const hx = PAD + CP + 28;
    const textMax = ringCx - ringR - 30 - hx;

    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = f(18, 600);
    ctx.fillText(fit(ctx, data.meta, textMax), hx, y + 50);
    ctx.fillStyle = '#ffffff';
    ctx.font = f(40, 800);
    ctx.fillText(fit(ctx, data.title, textMax), hx, y + 94);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = f(18, 500);
    ctx.fillText(fit(ctx, data.caption, textMax), hx, y + 136);

    const pct = data.pct ?? null;
    ring(ctx, ringCx, ringCy, ringR, 13, 'rgba(255,255,255,0.14)', 1);

    if (pct !== null && pct > 0) {
        ring(
            ctx,
            ringCx,
            ringCy,
            ringR,
            13,
            pct >= 100 ? T.cSuccess : T.brand,
            Math.min(1, pct / 100),
        );
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = f(28, 800);
    ctx.fillText(
        pct === null ? '—' : `${Math.round(pct)}%`,
        ringCx,
        ringCy - 6,
    );
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = f(12, 700);
    ctx.fillText(spaced('P2H'), ringCx, ringCy + 20);
    ctx.textAlign = 'left';
    y += HEAD_H + GAP;

    // ── KPI ───────────────────────────────────────────────────────────────────
    const kw = (INNER - GAP * (data.kpis.length - 1)) / data.kpis.length;
    data.kpis.forEach((k, i) => {
        const x = PAD + i * (kw + GAP);
        card(ctx, x, y, kw, KPI_H, R_CARD);

        const [iconBg, iconFg] = {
            check: [T.brandSoft, T.foreground],
            clock: [T.warningSoft, T.warning],
            x: [T.dangerSoft, T.danger],
            alert: [T.muted, T.foreground],
        }[k.icon];
        ctx.fillStyle = iconBg;
        rr(ctx, x + 20, y + 20, 36, 36, 12);
        ctx.fill();
        drawIcon(ctx, k.icon, x + 38, y + 38, iconFg);

        ctx.fillStyle = T.mutedForeground;
        ctx.font = f(14, 700);
        ctx.fillText(
            fit(ctx, spaced(k.label.toUpperCase()), kw - 86),
            x + 66,
            y + 38,
        );

        ctx.fillStyle =
            k.tone === 'danger'
                ? T.danger
                : k.tone === 'warning'
                  ? T.warning
                  : T.foreground;
        ctx.font = f(40, 800);
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(k.value, x + 20, y + 96);

        if (k.unit) {
            const vw = ctx.measureText(k.value).width;
            ctx.fillStyle = T.mutedForeground;
            ctx.font = f(20, 600);
            ctx.fillText(k.unit, x + 20 + vw + 4, y + 96);
        }

        ctx.textBaseline = 'middle';

        if (k.sub) {
            const st = k.subTone ?? 'muted';
            ctx.fillStyle = {
                muted: T.mutedForeground,
                warning: T.warning,
                danger: T.danger,
                success: T.success,
            }[st];
            ctx.font = f(15, st === 'muted' ? 500 : 600);
            ctx.fillText(fit(ctx, k.sub, kw - 40), x + 20, y + 112);
        }
    });
    y += KPI_H + GAP;

    // ── Donut: cakupan P2H & kondisi unit ────────────────────────────────────
    const aa = data.sudah.filter((u) => u.temuan === 'AA').length;
    const temuanBiasa = data.sudah.filter((u) => u.temuan === 'temuan').length;
    const layak = data.sudah.length - aa - temuanBiasa;

    donutCard(PAD, y, 'Cakupan P2H', [
        { label: 'Sudah P2H', value: data.sudah.length, color: T.cSuccess },
        { label: 'Belum P2H', value: data.belum.length, color: T.cWarning },
        { label: 'BD / Tdk Ready', value: data.bd.length, color: T.cDanger },
    ]);
    donutCard(PAD + HALF + GAP, y, 'Kondisi Unit', [
        { label: 'Layak', value: layak, color: T.cSuccess },
        { label: 'Ada temuan', value: temuanBiasa, color: T.cWarning },
        { label: 'Temuan AA', value: aa, color: T.cCritical },
        { label: 'BD', value: data.bd.length, color: T.cDanger },
    ]);
    y += DONUT_H + GAP;

    // ── Bar: PA per jenis & status temuan ────────────────────────────────────
    {
        const x = PAD;
        card(ctx, x, y, HALF, barsH, R_CARD);
        cardTitle(ctx, x + CP, y + 38, 'PA per Jenis Unit');
        let ry = y + TITLE_H + 6;

        if (pa.length === 0) {
            emptyText(ctx, 'Belum ada data PA', x + CP, ry + 14);
        }

        pa.forEach((p) => {
            ctx.fillStyle = T.foreground;
            ctx.font = f(16, 700);
            ctx.fillText(fit(ctx, p.label, HALF - CP * 2 - 90), x + CP, ry);
            ctx.textAlign = 'right';
            ctx.font = f(18, 800);
            ctx.fillStyle = paText(p.pa);
            ctx.fillText(
                p.pa === null ? '—' : `${formatNum(p.pa)}%`,
                x + HALF - CP,
                ry,
            );
            ctx.textAlign = 'left';
            hbar(
                ctx,
                x + CP,
                ry + 16,
                HALF - CP * 2,
                10,
                (p.pa ?? 0) / 100,
                paColor(p.pa),
            );
            ctx.fillStyle = T.mutedForeground;
            ctx.font = f(13, 500);
            ctx.fillText(`${p.total} unit · ${p.bd} BD`, x + CP, ry + 38);
            ry += PA_ROW;
        });
    }
    {
        const x = PAD + HALF + GAP;
        card(ctx, x, y, HALF, barsH, R_CARD);
        cardTitle(
            ctx,
            x + CP,
            y + 38,
            'Status Temuan',
            tm.open + tm.progress + tm.closed,
        );
        const rows = [
            { label: 'Open', value: tm.open, color: T.cDanger },
            { label: 'Progress', value: tm.progress, color: T.cWarning },
            { label: 'Closed', value: tm.closed, color: T.cSuccess },
            { label: 'Overdue', value: tm.overdue, color: T.cCritical },
        ];
        const max = Math.max(1, ...rows.map((r) => r.value));
        let ry = y + TITLE_H + 14;
        const labelW = 96;
        const bw = HALF - CP * 2 - labelW - 50;
        rows.forEach((r) => {
            ctx.fillStyle = T.foreground;
            ctx.font = f(16, 600);
            ctx.fillText(r.label, x + CP, ry);
            hbar(ctx, x + CP + labelW, ry - 9, bw, 18, r.value / max, r.color);
            ctx.textAlign = 'right';
            ctx.font = f(18, 800);
            ctx.fillStyle =
                r.label === 'Overdue' && r.value > 0 ? T.danger : T.foreground;
            ctx.fillText(String(r.value), x + HALF - CP, ry);
            ctx.textAlign = 'left';
            ry += 50;
        });
    }
    y += barsH + GAP;

    // ── Temuan kritis (AA) ────────────────────────────────────────────────────
    if (kritisH) {
        card(ctx, PAD, y, INNER, kritisH, R_CARD);
        cardTitle(
            ctx,
            PAD + CP,
            y + 38,
            'Temuan Kritis (AA)',
            kritis.length,
            T.dangerSoft,
            T.danger,
        );
        let ry = y + TITLE_H;
        const bx = PAD + CP;
        const bw = INNER - CP * 2;
        kritisShown.forEach((k) => {
            const rh = KRITIS_ROW - 8;
            ctx.fillStyle = T.dangerSoft;
            rr(ctx, bx, ry, bw, rh, R_ITEM);
            ctx.fill();
            const mid = ry + rh / 2;
            ctx.fillStyle = T.danger;
            ctx.font = f(18, 800);
            ctx.fillText(fit(ctx, k.no_unit, 170), bx + 16, mid);

            const st = {
                open: { label: 'OPEN', bg: T.danger },
                progress: { label: 'PROGRESS', bg: T.warning },
                closed: { label: 'CLOSED', bg: T.success },
            }[k.status];
            ctx.font = f(14, 700);
            const sw = ctx.measureText(st.label).width + 18;
            const sx = bx + bw - 16 - sw;
            pill(ctx, sx, mid, st.label, st.bg);

            ctx.textAlign = 'right';
            ctx.fillStyle = T.mutedForeground;
            ctx.font = f(14, 500);
            ctx.fillText(
                fit(ctx, k.pic ? `PIC ${k.pic}` : 'PIC belum ada', 180),
                sx - 12,
                mid,
            );
            ctx.textAlign = 'left';

            ctx.fillStyle = T.foreground;
            ctx.font = f(16, 600);
            ctx.fillText(
                fit(
                    ctx,
                    k.item || 'Item tidak diisi',
                    sx - 12 - 190 - (bx + 200),
                ),
                bx + 200,
                mid,
            );
            ry += KRITIS_ROW;
        });

        if (kritis.length > KRITIS_MAX) {
            emptyText(
                ctx,
                `+${kritis.length - KRITIS_MAX} temuan kritis lainnya`,
                bx,
                ry + 12,
            );
        }

        y += kritisH + GAP;
    }

    // ── Bar lama BD per unit ─────────────────────────────────────────────────
    card(ctx, PAD, y, INNER, bdH, R_CARD);
    cardTitle(
        ctx,
        PAD + CP,
        y + 38,
        'Unit BD / Tidak Ready',
        data.bd.length,
        T.dangerSoft,
        T.danger,
    );
    // Rekap status progress di kanan judul
    {
        const counts = PROGRESS_ORDER.map((k) => ({
            k,
            n: data.bd.filter((b) => (b.progress_status ?? 'belum') === k)
                .length,
        })).filter((c) => c.n > 0);
        let rx = PAD + INNER - CP;
        ctx.textAlign = 'right';
        [...counts].reverse().forEach((c) => {
            const meta = PROGRESS[c.k];
            const label = `${c.n} ${meta.short}`;
            ctx.font = f(14, 700);
            const w = ctx.measureText(label).width + 20;
            ctx.fillStyle = meta.soft;
            rr(ctx, rx - w, y + 24, w, 28, 14);
            ctx.fill();
            ctx.fillStyle = meta.fg;
            ctx.fillText(label, rx - 10, y + 39);
            rx -= w + 8;
        });
        ctx.textAlign = 'left';
    }
    {
        let ry = y + TITLE_H;

        if (data.bd.length === 0) {
            emptyText(ctx, 'Tidak ada unit BD', PAD + CP, ry + 16);
        }

        const maxHari = Math.max(1, ...data.bd.map((b) => b.hari ?? 30));
        const leftW = 560;
        const valW = 90;
        const barX = PAD + CP + leftW;
        const barW = INNER - CP * 2 - leftW - valW;
        data.bd.forEach((b, i) => {
            if (i > 0) {
                ctx.fillStyle = T.border;
                ctx.fillRect(PAD + CP, ry - 12, INNER - CP * 2, 1);
            }

            // Baris 1: unit · tipe · status progress · tanda tidak ada update
            let lx = PAD + CP;
            ctx.fillStyle = T.foreground;
            ctx.font = f(18, 800);
            const name = fit(ctx, b.no_unit, 150);
            ctx.fillText(name, lx, ry + 14);
            lx += ctx.measureText(name).width + 10;
            lx += pill(ctx, lx, ry + 14, fit(ctx, b.status, 120), T.danger) + 8;
            const meta = PROGRESS[b.progress_status ?? 'belum'];
            lx +=
                softPill(
                    ctx,
                    lx,
                    ry + 14,
                    meta.label,
                    meta.soft,
                    meta.fg,
                    meta.dot,
                ) + 8;

            if (b.stale) {
                softPill(
                    ctx,
                    lx,
                    ry + 14,
                    b.update_hari === null || b.update_hari === undefined
                        ? 'Tidak ada update'
                        : `Tidak ada update ${b.update_hari} hr`,
                    '#FFFFFF',
                    T.danger,
                    null,
                    T.danger,
                );
            }

            const hari = b.hari ?? maxHari;
            const color =
                b.hari === null || b.hari >= 7
                    ? T.cCritical
                    : b.hari >= 3
                      ? T.cDanger
                      : T.cWarning;
            hbar(
                ctx,
                barX,
                ry + 5,
                barW,
                18,
                Math.max(0.02, hari / maxHari),
                color,
            );
            ctx.textAlign = 'right';
            ctx.fillStyle = T.danger;
            ctx.font = f(18, 800);
            ctx.fillText(
                b.hari === null
                    ? '>30 hr'
                    : b.hari === 0
                      ? 'Baru'
                      : `${b.hari} hr`,
                PAD + INNER - CP,
                ry + 14,
            );
            ctx.textAlign = 'left';

            // Baris 2: penyebab
            ctx.fillStyle = T.mutedForeground;
            ctx.font = f(14, 500);
            ctx.fillText(
                fit(ctx, b.penyebab || 'Penyebab belum diisi', INNER - CP * 2),
                PAD + CP,
                ry + 44,
            );

            // Baris 3: catatan progress + kapan diupdate
            const upd =
                b.update_hari === null || b.update_hari === undefined
                    ? ''
                    : b.update_hari === 0
                      ? ' · update hari ini'
                      : ` · update ${b.update_hari} hr lalu`;
            ctx.font = f(14, 700);
            ctx.fillStyle = meta.fg;
            ctx.fillText('Progress:', PAD + CP, ry + 70);
            const pw = ctx.measureText('Progress: ').width;
            ctx.font = f(14, 500);
            ctx.fillStyle = b.progress ? T.foreground : T.mutedForeground;
            ctx.fillText(
                fit(
                    ctx,
                    (b.progress || 'Belum ada catatan') + upd,
                    INNER - CP * 2 - pw,
                ),
                PAD + CP + pw,
                ry + 70,
            );
            ry += BD_ROW;
        });
    }
    y += bdH + GAP;

    // ── Grid unit Belum / Sudah P2H ──────────────────────────────────────────
    const chipW = (INNER - CP * 2 - CHIP_GAP * (CHIP_COLS - 1)) / CHIP_COLS;
    const chips = (
        title: string,
        units: SummaryImageUnit[],
        kind: 'sudah' | 'belum',
    ) => {
        const h = chipSectionH(units.length);
        card(ctx, PAD, y, INNER, h, R_CARD);
        cardTitle(ctx, PAD + CP, y + 38, title, units.length);
        const gy = y + TITLE_H;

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
            const mid = cy + CHIP_H / 2 + 1;
            let fill = T.successSoft;
            let text = T.foreground;
            let dot: string | null = T.cSuccess;
            let tag: string | null = null;

            if (kind === 'sudah' && u.temuan === 'AA') {
                fill = T.dangerSoft;
                text = T.danger;
                dot = T.cCritical;
            } else if (kind === 'sudah' && u.temuan) {
                fill = T.warningSoft;
                dot = T.cWarning;
            } else if (kind === 'belum') {
                const lama = u.hari === null || (u.hari ?? 1) >= 2;
                fill = lama ? T.dangerSoft : T.muted;
                text = lama ? T.danger : T.foreground;
                dot = null;
                tag = lama ? (u.hari === null ? '>30h' : `${u.hari}h`) : null;
            }

            ctx.fillStyle = fill;
            rr(ctx, cx, cy, chipW, CHIP_H, R_ITEM);
            ctx.fill();
            let rightW = 0;

            if (tag) {
                ctx.font = f(13, 800);
                const tw = ctx.measureText(tag).width;
                ctx.fillStyle = T.danger;
                ctx.fillText(tag, cx + chipW - 12 - tw, mid);
                rightW = tw + 14;
            }

            let lx = cx + 14;

            if (dot) {
                ctx.fillStyle = dot;
                ctx.beginPath();
                ctx.arc(cx + 19, mid, 5, 0, Math.PI * 2);
                ctx.fill();
                lx = cx + 32;
            }

            ctx.fillStyle = text;
            ctx.font = f(16, 700);
            ctx.fillText(
                fit(ctx, u.no_unit, cx + chipW - 10 - rightW - lx),
                lx,
                mid,
            );
        });
        y += h + GAP;
    };
    chips('Belum P2H', data.belum, 'belum');
    chips('Sudah P2H', data.sudah, 'sudah');

    // ── Legenda & footer ──────────────────────────────────────────────────────
    y += 6 - GAP + 10;
    let lx = PAD + 4;
    [
        { label: 'Layak', color: T.cSuccess },
        { label: 'Ada temuan', color: T.cWarning },
        { label: 'Temuan AA', color: T.cCritical },
        { label: 'BD / belum P2H ≥2 hari (nh = n hari)', color: T.cDanger },
    ].forEach((item) => {
        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.arc(lx + 6, y + 12, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = T.mutedForeground;
        ctx.font = f(15, 500);
        ctx.fillText(item.label, lx + 18, y + 12);
        lx += 18 + ctx.measureText(item.label).width + 26;
    });
    ctx.fillStyle = T.mutedForeground;
    ctx.font = f(14, 500);
    ctx.fillText(fit(ctx, data.footer, INNER), PAD + 4, y + 46);

    return canvas;

    function donutCard(
        x: number,
        top: number,
        title: string,
        segs: { label: string; value: number; color: string }[],
    ) {
        card(ctx, x, top, HALF, DONUT_H, R_CARD);
        cardTitle(ctx, x + CP, top + 38, title);
        const total = segs.reduce((n, s) => n + s.value, 0);
        const r = 84;
        const th = 24;
        const cx = x + CP + r + 4;
        const cy = top + TITLE_H + 100;
        ring(ctx, cx, cy, r, th, T.track, 1);
        let start = -Math.PI / 2;
        segs.forEach((s) => {
            if (!total || !s.value) {
                return;
            }

            const ang = (s.value / total) * Math.PI * 2;
            ctx.save();
            ctx.strokeStyle = s.color;
            ctx.lineWidth = th;
            ctx.beginPath();
            ctx.arc(cx, cy, r, start, start + ang);
            ctx.stroke();
            ctx.restore();
            start += ang;
        });
        ctx.textAlign = 'center';
        ctx.fillStyle = T.foreground;
        ctx.font = f(36, 800);
        ctx.fillText(String(total), cx, cy - 6);
        ctx.fillStyle = T.mutedForeground;
        ctx.font = f(13, 700);
        ctx.fillText(spaced('UNIT'), cx, cy + 22);
        ctx.textAlign = 'left';

        const lx0 = cx + r + 34;
        const rowH = 44;
        let ly = cy - ((segs.length - 1) * rowH) / 2;
        segs.forEach((s) => {
            ctx.fillStyle = s.color;
            rr(ctx, lx0, ly - 7, 14, 14, 4);
            ctx.fill();
            ctx.fillStyle = T.mutedForeground;
            ctx.font = f(15, 600);
            ctx.fillText(
                fit(ctx, s.label, x + HALF - CP - lx0 - 112),
                lx0 + 22,
                ly,
            );
            ctx.textAlign = 'right';
            ctx.fillStyle = T.foreground;
            ctx.font = f(18, 800);
            ctx.fillText(String(s.value), x + HALF - CP - 50, ly);
            ctx.fillStyle = T.mutedForeground;
            ctx.font = f(13, 600);
            ctx.fillText(
                total ? `${Math.round((s.value / total) * 100)}%` : '–',
                x + HALF - CP,
                ly,
            );
            ctx.textAlign = 'left';
            ly += rowH;
        });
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

function cardTitle(
    ctx: CanvasRenderingContext2D,
    x: number,
    mid: number,
    title: string,
    count?: number,
    bg: string = T.muted,
    fg: string = T.foreground,
) {
    ctx.fillStyle = T.foreground;
    ctx.font = f(20, 700);
    ctx.fillText(title, x, mid);

    if (count === undefined) {
        return;
    }

    const tw = ctx.measureText(title).width;
    ctx.font = f(15, 700);
    const cw = ctx.measureText(String(count)).width + 20;
    ctx.fillStyle = bg;
    rr(ctx, x + tw + 10, mid - 14, cw, 28, 14);
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.fillText(String(count), x + tw + 20, mid + 1);
}

function emptyText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    mid: number,
) {
    ctx.fillStyle = T.mutedForeground;
    ctx.font = f(17, 500);
    ctx.fillText(text, x, mid);
}

/** Pill lembut dengan titik warna (dot) dan garis tepi opsional; mengembalikan lebarnya. */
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
    ctx.font = f(14, 700);
    const pad = dot ? 28 : 12;
    const w = ctx.measureText(label).width + pad + 12;
    ctx.fillStyle = bg;
    rr(ctx, x, mid - 14, w, 28, 14);
    ctx.fill();

    if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.5;
        ctx.stroke();
    }

    if (dot) {
        ctx.fillStyle = dot;
        ctx.beginPath();
        ctx.arc(x + 15, mid, 5, 0, Math.PI * 2);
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
 * gambar diunduh. Caption juga disalin ke clipboard sebagai cadangan,
 * karena sebagian aplikasi mengabaikan teks saat berbagi file.
 */
export async function shareSummaryImage(
    canvas: HTMLCanvasElement,
    filename: string,
    caption?: string,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
    const blob = await new Promise<Blob | null>((r) =>
        canvas.toBlob(r, 'image/png'),
    );

    if (!blob) {
        throw new Error('Gagal membuat gambar');
    }

    const file = new File([blob], filename, { type: 'image/png' });

    if (caption) {
        await navigator.clipboard?.writeText(caption).catch(() => undefined);
    }

    if (navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share(
                caption ? { files: [file], text: caption } : { files: [file] },
            );

            return 'shared';
        } catch (e) {
            if ((e as DOMException).name === 'AbortError') {
                return 'cancelled';
            }
            // Share gagal karena alasan lain → lanjut unduh
        }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    return 'downloaded';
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

/** Kartu: bg-card + shadow-sm (--shadow-1) */
function card(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
) {
    ctx.save();
    ctx.shadowColor = 'rgba(20,20,20,0.06)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = T.card;
    rr(ctx, x, y, w, h, r);
    ctx.fill();
    ctx.restore();
}

/** Pill berwarna untuk legenda; mengembalikan lebarnya. */
function pill(
    ctx: CanvasRenderingContext2D,
    x: number,
    mid: number,
    label: string,
    bg: string,
): number {
    ctx.font = f(14, 700);
    const w = ctx.measureText(label).width + 18;
    ctx.fillStyle = bg;
    rr(ctx, x, mid - 13, w, 26, 13);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, x + 9, mid + 1);

    return w;
}

/** Ikon garis sederhana bergaya lucide (check, clock, alert-triangle, x). */
function drawIcon(
    ctx: CanvasRenderingContext2D,
    name: SummaryImageKpi['icon'],
    cx: number,
    cy: number,
    color: string,
) {
    ctx.save();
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
