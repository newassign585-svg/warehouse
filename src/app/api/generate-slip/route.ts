import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

// Page size: 21.7cm x 28.8cm → points (1cm = 28.3465pt)
const PAGE_W = 615;
const PAGE_H = 816;
const LM = 28; // left margin
const RM = 28; // right margin
const CW = PAGE_W - LM - RM; // content width = 559

type Page = ReturnType<PDFDocument["addPage"]>;
type Font = Awaited<ReturnType<PDFDocument["embedFont"]>>;

// ── Drawing helpers ──
function hl(p: Page, x1: number, y: number, x2: number, t = 0.6) {
    p.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: t, color: rgb(0, 0, 0) });
}
function vl(p: Page, x: number, y1: number, y2: number, t = 0.6) {
    p.drawLine({ start: { x, y: y1 }, end: { x, y: y2 }, thickness: t, color: rgb(0, 0, 0) });
}
function box(p: Page, x: number, y: number, w: number, h: number, t = 0.6) {
    p.drawRectangle({ x, y, width: w, height: h, borderColor: rgb(0, 0, 0), borderWidth: t });
}
function txt(p: Page, text: string, x: number, y: number, f: Font, sz: number) {
    p.drawText(text, { x, y, size: sz, font: f, color: rgb(0, 0, 0) });
}
function s(v: string | number | null | undefined): string {
    return v == null ? "" : String(v);
}
function fmtDate(d: string | null): string {
    if (!d) return "";
    try { return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "numeric" }); }
    catch { return s(d); }
}
function fmtTime(d: string | null): string {
    if (!d) return "";
    try { return new Date(d).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true }); }
    catch { return ""; }
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function first(v: any) { return Array.isArray(v) ? (v.length > 0 ? v[0] : null) : v; }

// ── Interfaces ──
interface SnapshotRow { product_id: number; quantity: number; snapshot_time: string; snapshot_date: string | null; product: { name: string; unit_weight: number } | { name: string; unit_weight: number }[] | null; shifts: { name: string } | { name: string }[] | null; }
interface ProductRow { quantity: number; product: { id: number; name: string; unit_weight: number; unit: string } | { id: number; name: string; unit_weight: number; unit: string }[] | null; }

// ═══════════════════════════════════════════════════════════════
//  DRAW PAGE 1 — FINISHED GOODS LOADING SLIP
// ═══════════════════════════════════════════════════════════════
function drawPage1(
    p: Page, font: Font, bold: Font,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    task: any, doMaster: any,
    clientName: string, transporterName: string, supervisorName: string,
    products: { name: string; quantity: number; unit: string; unitWeight: number; id: number }[],
    snapshotsByProduct: Map<number, { productName: string; entries: { bags: number; dateShift: string }[] }>,
    loaderNames: string[],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    submission: any,
) {
    const R = LM + CW; // right edge

    // ── HEADER ──
    let y = PAGE_H - 28;
    const t1 = "HINDUSTAN UNILEVER LIMITED";
    txt(p, t1, (PAGE_W - bold.widthOfTextAtSize(t1, 14)) / 2, y, bold, 14);
    y -= 16;
    const t2 = "FINISHED GOODS LOADING SLIP";
    txt(p, t2, (PAGE_W - bold.widthOfTextAtSize(t2, 11)) / 2, y, bold, 11);
    y -= 20;

    // ── LOADING SLIP NO. / DATE row ──
    const slipNo = s(task.slug || doMaster?.do_number);
    box(p, LM, y - 18, CW, 18);
    txt(p, "LOADING SLIP NO.:", LM + 4, y - 13, bold, 9);
    txt(p, slipNo, LM + 118, y - 14, bold, 12);
    txt(p, "DATE :", R - 160, y - 13, bold, 9);
    txt(p, fmtDate(doMaster?.do_date), R - 115, y - 13, font, 9);
    y -= 18;

    // ════════════════════════════════════════════
    //  A) Security Dept — 7 rows, 3 logical columns
    // ════════════════════════════════════════════
    const secRowH = 14;
    const secRows = 7;
    const secH = secRowH * secRows + 14; // +14 for header
    box(p, LM, y - secH, CW, secH, 0.8);

    // Header
    txt(p, "A) Security Dept", LM + 4, y - 11, bold, 9);
    hl(p, LM, y - 14, R, 0.4);
    y -= 14;

    // Column dividers (3 columns matching template: left fields | doc checklist + Yes/No | right)
    const secCol1 = LM + 170;   // left fields → doc checklist
    const secCol2 = LM + 320;   // Yes/No position
    const secCol3 = LM + 380;   // right column start
    vl(p, secCol1, y, y - secRows * secRowH, 0.4);
    vl(p, secCol2, y, y - secRows * secRowH, 0.4);
    vl(p, secCol3, y, y - secRows * secRowH, 0.4);

    // Left column labels & values
    const secLeftLabels = ["Lorry No", "Transporter", "Driver Name", "Cleaner Name", "Taken on - Date", "Taken on - Time", ""];
    const secLeftVals = [s(doMaster?.vehicle_no), transporterName, "", "", fmtDate(task.loading_date), fmtTime(task.planned_start_time), ""];
    // Middle column labels
    const secMidLabels = ["Driving License", "Lorry Permit", "Insurance Receipt", "Tax Receipts", "Lorry Fitness Cert", "RTO Permit", "PUC Certificate"];
    // Right column
    const secRightLabels = ["Lorry Checked By -", "", "Security Officer/Supervisor", "", "Any Other Remarks", "", ""];

    for (let r = 0; r < secRows; r++) {
        const ry = y - r * secRowH - 11;
        // Left
        txt(p, secLeftLabels[r], LM + 4, ry, font, 8);
        txt(p, secLeftVals[r], LM + 85, ry, font, 8);
        // Middle (doc checklist + Yes/No)
        txt(p, secMidLabels[r], secCol1 + 4, ry, font, 7.5);
        txt(p, "Yes / No", secCol2 + 4, ry, font, 7.5);
        // Right
        txt(p, secRightLabels[r], secCol3 + 4, ry, font, 7.5);
        // row line
        if (r < secRows - 1) hl(p, LM, y - (r + 1) * secRowH, R, 0.3);
    }

    y -= secRows * secRowH;
    y -= 4; // small gap

    // ── REMARKS ──
    box(p, LM, y - 20, CW, 20, 0.8);
    txt(p, "REMARKS :", LM + 4, y - 14, bold, 9);
    y -= 24;

    // ════════════════════════════════════════════
    //  B) Depot / RS Name
    // ════════════════════════════════════════════
    const prodRows = 8; // a-h
    const prodRowH = 14;
    const depotHeaderH = 14;
    const depotLrH = 14;
    const depotColHdrH = 14;
    const depotSignH = 16;
    const depotH = depotHeaderH + depotLrH + depotColHdrH + prodRows * prodRowH + depotSignH;

    box(p, LM, y - depotH, CW, depotH, 0.8);

    // Row: B) Depot / RS Name: ___
    txt(p, "B) Depot / RS Name :", LM + 4, y - 11, bold, 9);
    txt(p, clientName, LM + 130, y - 11, font, 9);
    hl(p, LM, y - depotHeaderH, R, 0.4);
    y -= depotHeaderH;

    // Row: L.R. No
    txt(p, "L  R  No :", LM + 4, y - 11, font, 8);
    hl(p, LM, y - depotLrH, R, 0.4);
    y -= depotLrH;

    // Column headers: Finished goods | UM (Bags/CLDs) | Qty (MT/Kgs.)
    const depC1 = LM; // letter col start
    const depC2 = LM + 280; // UM column
    const depC3 = LM + 400; // Qty column
    txt(p, "Finished goods to be loaded :", LM + 4, y - 10, bold, 8);
    txt(p, "UM (Bags / CLDs)", depC2 + 4, y - 10, bold, 8);
    txt(p, "Qty (MT / Kgs.)", depC3 + 4, y - 10, bold, 8);
    vl(p, depC2, y, y - depotColHdrH - prodRows * prodRowH, 0.4);
    vl(p, depC3, y, y - depotColHdrH - prodRows * prodRowH, 0.4);
    hl(p, LM, y - depotColHdrH, R, 0.4);
    y -= depotColHdrH;

    // Product rows a-h
    const letters = "abcdefgh";
    for (let i = 0; i < prodRows; i++) {
        const ry = y - i * prodRowH - 10;
        txt(p, `${letters[i]})`, LM + 4, ry, font, 8);
        if (i < products.length) {
            txt(p, products[i].name, LM + 22, ry, font, 8);
            txt(p, products[i].unit, depC2 + 4, ry, font, 8);
            const totalWt = (products[i].quantity * products[i].unitWeight).toFixed(2);
            txt(p, `${products[i].quantity} (${totalWt} MT)`, depC3 + 4, ry, font, 8);
        }
        hl(p, LM, y - (i + 1) * prodRowH, R, 0.3);
    }
    y -= prodRows * prodRowH;

    // Sign by Despatch Clerk / Date/Time of Slip Issued
    txt(p, "Sign  by Despatch Clerk:", LM + 4, y - 12, font, 7.5);
    txt(p, "Date / Time of Slip Issued:", LM + 280, y - 12, font, 7.5);
    txt(p, `${fmtDate(task.loading_date)} ${fmtTime(task.planned_start_time)}`, LM + 410, y - 12, font, 7.5);
    y -= depotSignH;

    // ════════════════════════════════════════════
    //  C) BSR Dept  — Top table
    // ════════════════════════════════════════════
    const bsrHeaderH = 14;
    const bsrColHdrH = 14;
    const bsrDataRows = 2;
    const bsrRowH = 14;
    const bsrTopH = bsrHeaderH + bsrColHdrH + bsrDataRows * bsrRowH;

    box(p, LM, y - bsrTopH, CW, bsrTopH, 0.8);

    txt(p, "C) BSR Dept.", LM + 4, y - 11, bold, 9);
    hl(p, LM, y - bsrHeaderH, R, 0.4);
    y -= bsrHeaderH;

    // Column headers for BSR top
    const bsrC1 = LM;
    const bsrC2 = LM + 80;
    const bsrC3 = LM + 220;
    const bsrC4 = LM + 350;
    txt(p, "BSR", bsrC1 + 12, y - 10, bold, 7.5);
    txt(p, "Loading Started at", bsrC2 + 8, y - 10, bold, 7.5);
    txt(p, "Loading Finished", bsrC3 + 8, y - 10, bold, 7.5);
    txt(p, "Name of Loading Contractor", bsrC4 + 8, y - 10, bold, 7.5);
    vl(p, bsrC2, y, y - bsrColHdrH - bsrDataRows * bsrRowH, 0.4);
    vl(p, bsrC3, y, y - bsrColHdrH - bsrDataRows * bsrRowH, 0.4);
    vl(p, bsrC4, y, y - bsrColHdrH - bsrDataRows * bsrRowH, 0.4);
    hl(p, LM, y - bsrColHdrH, R, 0.4);
    y -= bsrColHdrH;

    // BSR data rows
    txt(p, s(task.bay_number), bsrC1 + 12, y - 10, font, 7.5);
    txt(p, fmtTime(task.planned_start_time), bsrC2 + 8, y - 10, font, 7.5);
    txt(p, submission ? fmtTime(submission.submit_time) : "", bsrC3 + 8, y - 10, font, 7.5);
    txt(p, loaderNames.join(", "), bsrC4 + 8, y - 10, font, 6.5);
    for (let r = 0; r < bsrDataRows; r++) {
        hl(p, LM, y - (r + 1) * bsrRowH, R, 0.3);
    }
    y -= bsrDataRows * bsrRowH;
    y -= 6;

    // ── BSR Product / Bags / Date-Shift detail table ──
    const detailRowH = 14;
    const detailDataRows = Math.max(products.length, 4);
    const detailH = detailRowH + detailDataRows * detailRowH; // header + data

    box(p, LM, y - detailH, CW, detailH, 0.8);

    // 7 columns: BSR | PRODUCT | BAGS | DATE/SHIFT | PRODUCT | BAGS | DATE/SHIFT
    const dc: number[] = [];
    const dcW = [45, 100, 55, 75, 100, 55, CW - 45 - 100 - 55 - 75 - 100 - 55]; // widths
    let cx = LM;
    for (const w of dcW) { dc.push(cx); cx += w; }
    const dcLabels = ["BSR", "PRODUCT", "BAGS", "DATE/SHIFT", "PRODUCT", "BAGS", "DATE/SHIFT"];

    // Header
    for (let i = 0; i < dcLabels.length; i++) {
        txt(p, dcLabels[i], dc[i] + 4, y - 10, bold, 7);
        if (i > 0) vl(p, dc[i], y, y - detailH, 0.4);
    }
    hl(p, LM, y - detailRowH, R, 0.5);

    // Data
    let dy = y - detailRowH;
    for (let i = 0; i < detailDataRows; i++) {
        const ry = dy - i * detailRowH - 10;
        if (i < products.length) {
            txt(p, s(task.bay_number), dc[0] + 4, ry, font, 6.5);
            txt(p, products[i].name, dc[1] + 4, ry, font, 6.5);
            const snapData = snapshotsByProduct.get(products[i].id);
            if (snapData && snapData.entries.length > 0) {
                txt(p, String(snapData.entries.reduce((sum, e) => sum + e.bags, 0)), dc[2] + 4, ry, font, 6.5);
                txt(p, snapData.entries[0]?.dateShift || "", dc[3] + 4, ry, font, 5.5);
            } else {
                txt(p, String(products[i].quantity), dc[2] + 4, ry, font, 6.5);
            }
        }
        hl(p, LM, dy - (i + 1) * detailRowH, R, 0.3);
    }
    y = dy - detailDataRows * detailRowH;
    y -= 6;

    // ── Signatures row ──
    const sigH = 28;
    box(p, LM, y - sigH, CW, sigH, 0.8);
    const sigW = CW / 4;
    const sigLabels = ["LOADING SUPERVISOR", "SECURITY", "Transporter Sign.", "Driver's Sign."];
    for (let i = 0; i < 4; i++) {
        txt(p, sigLabels[i], LM + sigW * i + 6, y - sigH + 4, bold, 7);
        if (i > 0) vl(p, LM + sigW * i, y, y - sigH, 0.4);
    }
    if (supervisorName) txt(p, supervisorName, LM + 6, y - 10, font, 7);
    y -= sigH;
    y -= 8;

    // ── D) FG Loading section ──
    const fgH = 36;
    box(p, LM, y - fgH, CW, fgH, 0.8);
    const fgC2 = LM + 180;
    const fgC3 = LM + 360;
    vl(p, fgC2, y, y - fgH, 0.4);
    vl(p, fgC3, y, y - fgH, 0.4);

    txt(p, "D) FG Loading as per Slip :", LM + 4, y - 10, bold, 7.5);
    txt(p, "Checked / Found", LM + 4, y - 20, font, 7.5);
    txt(p, "Correct", LM + 4, y - 30, font, 7.5);

    txt(p, "Invoice Prepared &", fgC2 + 4, y - 10, font, 7.5);
    txt(p, "released at", fgC2 + 4, y - 20, font, 7.5);

    txt(p, "Invoice / Annx. No.", fgC3 + 4, y - 10, font, 7.5);
    txt(p, s(doMaster?.invoice_number || task.invoice_number), fgC3 + 4, y - 22, font, 7.5);
    y -= fgH;
    y -= 6;

    // Note
    txt(p, "Note : ** To be used for Loading of Finished Goods, DFA, Pitch, Low Volatile & Cr Glycerine.", LM + 4, y - 8, bold, 6.5);
}

// ═══════════════════════════════════════════════════════════════
//  DRAW PAGE 2 — LORRY / TANKER CHECKING SLIP
// ═══════════════════════════════════════════════════════════════
function drawPage2(p: Page, font: Font, bold: Font) {
    const R = LM + CW;

    // ── Top grid table (empty for warehouse use) ──
    const gridCols = 7;
    const gridRows = 22;
    const gridRowH = 20;
    const gridH = gridRows * gridRowH;
    const gridTop = PAGE_H - 24;

    // Outer border
    box(p, LM, gridTop - gridH, CW, gridH, 0.8);

    // Column widths - matching template proportions
    const colWidths = [80, 80, 80, 80, 80, 80, CW - 480];
    const colX: number[] = [];
    let cx = LM;
    for (const w of colWidths) { colX.push(cx); cx += w; }

    // Vertical lines
    for (let c = 1; c < gridCols; c++) {
        vl(p, colX[c], gridTop, gridTop - gridH, 0.5);
    }
    // Horizontal lines
    for (let r = 1; r < gridRows; r++) {
        hl(p, LM, gridTop - r * gridRowH, R, 0.5);
    }

    // ── Lorry / Tanker Checking Slip ──
    let y = gridTop - gridH - 18;

    txt(p, "Lorry / Tanker Checking Slip", LM + 4, y, bold, 11);
    y -= 16;

    // Left column checklist (items 1–14) with Yes/No
    const leftItems = [
        "1) Any broken wooden Plank/Platform.",
        "2) Any sharp Nail, Angle, Projecting Out.",
        "3) Any  bad smell of chemical, fish etc.",
        "4) Is Lorry / Tanker body clean?",
        "5) Is body / Tarpaulin dry & clean?",
        "6) Is Tarpaulin quality OK?",
        "7) Is Tarpaulin sizes sufficient?",
        "8) Rope is thick & its quality OK?",
        "9) Reverse Horn is provided and working properly (Audible)",
        "10)  Broken / Damage wheel nuts",
        "11) Condition of Cab Mountings, Door, Floor and Steps",
        "12) Is Lorry used earlier for Coal, Oil, Chemical, fish, Mud?",
        "13) Main horn is provided and working properly (Audible)",
        "14)  All Tyres must be in good condition (Tread",
    ];

    const ynLeftX = LM + 305;
    const lineH = 12;
    let ly = y;

    for (const item of leftItems) {
        txt(p, item, LM + 4, ly, font, 7);
        txt(p, "Yes / No", ynLeftX, ly, font, 7);
        ly -= lineH;
    }
    // line 14 continuation
    txt(p, "      depth min 1.6mm)", LM + 4, ly, font, 7);
    ly -= lineH;

    // Right column checklist (items 16–21)
    const rightStartX = LM + 345;
    const ynRightX = R - 36;
    let ry = y;

    // 16
    txt(p, "16) Headlights, side indicators and backlights are", rightStartX, ry, font, 7);
    txt(p, "Yes / No", ynRightX, ry, font, 7);
    ry -= lineH;
    txt(p, "     provided & functioning properly", rightStartX, ry, font, 7);
    ry -= lineH;

    // 17
    txt(p, "17) The Main brakes & hand brakes are in good", rightStartX, ry, font, 7);
    txt(p, "Yes / No", ynRightX, ry, font, 7);
    ry -= lineH;
    txt(p, "     condition", rightStartX, ry, font, 7);
    ry -= lineH;

    // 18
    txt(p, "18) Are mirrors available and in good condition", rightStartX, ry, font, 7);
    txt(p, "Yes / No", ynRightX, ry, font, 7);
    ry -= lineH;

    // 19
    txt(p, "19) Availability of reflective stickers over the", rightStartX, ry, font, 7);
    txt(p, "Yes / No", ynRightX, ry, font, 7);
    ry -= lineH;
    txt(p, "     Vehicle (Front : White, Side : Yellow, back : red)", rightStartX, ry, font, 7);
    ry -= lineH;
    txt(p, "     min. 50 mm width along with breakdown Triangle", rightStartX, ry, font, 7);
    ry -= lineH;

    // 20
    txt(p, "20) Are  windshield intact and wipers working?", rightStartX, ry, font, 7);
    txt(p, "Yes / No", ynRightX, ry, font, 7);
    ry -= lineH;

    // 21
    txt(p, "21) Vehicle documents (DL, FC, PUC, RC) ETC.", rightStartX, ry, font, 7);
    txt(p, "Yes / No", ynRightX, ry, font, 7);
    ry -= lineH * 2;

    // Validity upto
    txt(p, "Validity upto :", rightStartX, ry, bold, 8);
    hl(p, rightStartX + 80, ry - 2, R, 0.5);
    ry -= 22;

    // Signature
    txt(p, "Signature :", rightStartX, ry, bold, 8);
    hl(p, rightStartX + 64, ry - 2, R, 0.5);

    // Bottom signatures
    const sigY = Math.min(ly, ry) - 24;
    hl(p, LM, sigY + 14, LM + 150, 0.6);
    hl(p, R - 180, sigY + 14, R, 0.6);
    txt(p, "Security Guard", LM + 30, sigY, bold, 9);
    txt(p, "Loading Supervisor", R - 150, sigY, bold, 9);
}

// ═══════════════════════════════════════════════════════════════
//  POST handler
// ═══════════════════════════════════════════════════════════════
export async function POST(req: Request) {
    try {
        const body = await req.json();
        const loadingTaskId = body.loadingTaskId;

        if (!loadingTaskId) {
            return new Response(JSON.stringify({ error: "loadingTaskId is required" }), {
                status: 400, headers: { "Content-Type": "application/json" },
            });
        }

        const supabase = createClient(supabaseUrl, supabaseAnonKey);

        // 1) Fetch loading task + DO + client + transporter + supervisor
        const { data: task, error: taskErr } = await supabase
            .from("loading_tasks")
            .select(`
        id, loading_date, planned_start_time, planned_end_time,
        bay_number, invoice_number, is_active, slug,
        do_master:do_id (
          id, do_number, vehicle_no, do_date, invoice_number,
          client:client_id ( name ),
          transporter:transporter_id ( name )
        ),
        users:supervisor_id ( name )
      `)
            .eq("id", loadingTaskId)
            .single();

        if (taskErr || !task) {
            return new Response(JSON.stringify({ error: taskErr?.message || "Task not found" }), {
                status: 404, headers: { "Content-Type": "application/json" },
            });
        }

        const doMaster = first(task.do_master);
        const clientName = s(first(doMaster?.client)?.name);
        const transporterName = s(first(doMaster?.transporter)?.name);
        const supervisorName = s(first(task.users)?.name);

        // 2) DO products
        const { data: doProducts } = await supabase
            .from("do_master_products")
            .select("quantity, product ( id, name, unit_weight, unit )")
            .eq("do_master_id", doMaster?.id);

        const products: { name: string; quantity: number; unit: string; unitWeight: number; id: number }[] = [];
        (doProducts as ProductRow[] | null)?.forEach((dp) => {
            const p = first(dp.product);
            if (p) products.push({ id: p.id, name: s(p.name), quantity: dp.quantity, unit: s(p.unit) || "Bags", unitWeight: p.unit_weight || 0 });
        });

        // 3) Snapshots
        const { data: snapshots } = await supabase
            .from("loading_snapshots")
            .select("product_id, quantity, snapshot_time, snapshot_date, product ( name, unit_weight ), shifts ( name )")
            .eq("loading_task_id", loadingTaskId)
            .order("snapshot_time", { ascending: true });

        const snapshotsByProduct = new Map<number, { productName: string; entries: { bags: number; dateShift: string }[] }>();
        (snapshots as SnapshotRow[] | null)?.forEach((snap) => {
            const p = first(snap.product);
            const sh = first(snap.shifts);
            if (!snapshotsByProduct.has(snap.product_id)) {
                snapshotsByProduct.set(snap.product_id, { productName: p?.name || "Unknown", entries: [] });
            }
            snapshotsByProduct.get(snap.product_id)!.entries.push({
                bags: snap.quantity,
                dateShift: sh?.name ? `${fmtDate(snap.snapshot_date)} / ${sh.name}` : fmtDate(snap.snapshot_time),
            });
        });

        // 4) Assigned loaders
        const { data: assignments } = await supabase
            .from("loading_task_assignments")
            .select("loader_id, assigned_at, status, loaders ( name )")
            .eq("loading_task_id", loadingTaskId)
            .eq("status", "active");

        const loaderNames: string[] = [];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (assignments as any[] | null)?.forEach((a) => {
            const loader = first(a.loaders);
            if (loader?.name) loaderNames.push(loader.name);
        });

        // 5) Submission
        const { data: submission } = await supabase
            .from("loading_task_submissions")
            .select("id, submit_time, remark")
            .eq("loading_task_id", loadingTaskId)
            .single();

        // ── CREATE PDF ──
        const pdfDoc = await PDFDocument.create();
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

        const p1 = pdfDoc.addPage([PAGE_W, PAGE_H]);
        drawPage1(p1, font, bold, task, doMaster, clientName, transporterName, supervisorName, products, snapshotsByProduct, loaderNames, submission);

        const p2 = pdfDoc.addPage([PAGE_W, PAGE_H]);
        drawPage2(p2, font, bold);

        const pdfBytes = await pdfDoc.save();
        const slipNo = s(task.slug || doMaster?.do_number);

        return new Response(Buffer.from(pdfBytes), {
            headers: {
                "Content-Type": "application/pdf",
                "Content-Disposition": `attachment; filename=loading-slip-${slipNo}.pdf`,
            },
        });
    } catch (err) {
        console.error("PDF generation error:", err);
        return new Response(
            JSON.stringify({ error: err instanceof Error ? err.message : "PDF generation failed" }),
            { status: 500, headers: { "Content-Type": "application/json" } }
        );
    }
}
