/* oepdf.js - downloads the questions with answers as a compact A4 PDF.
   Needs jsPDF + html2canvas (loaded in index.html). Load AFTER oescript.js.
   Layout: two columns per page, short options in a 2x2 grid. */
(() => {
  "use strict";

  const btn = document.getElementById("pdf-btn");
  if (!btn) return;

  // A4 at 96 dpi
  const PAGE_W = 794;
  const PAGE_H = 1123;
  const PAD_X = 30;
  const PAD_TOP = 26;
  const PAD_BOTTOM = 38; // room for footer
  const COL_GAP = 18;
  const COL_W = Math.floor((PAGE_W - PAD_X * 2 - COL_GAP) / 2);
  const SHORT_OPTION = 16; // options this short or shorter go in a 2x2 grid
  const FONT =
    "'AdorshoLipi','Segoe UI','Nirmala UI','Noto Sans Bengali',system-ui,Arial,sans-serif";

  const safe = (s) =>
    String(s)
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, " ")
      .trim();

  /* ---------- one question block ---------- */
  function questionHtml(q, i) {
    const picked = userAnswers[i];
    const short = q.options.every((o) => [...String(o)].length <= SHORT_OPTION);

    const opts = q.options
      .map((text, j) => {
        const isCorrect = j === q.correct;
        const isWrong = j === picked && !isCorrect;
        let bg = "#fff";
        let border = "#ddd5c3";
        let mark = "";
        if (isCorrect) {
          bg = "#d9f2df";
          border = "#28a745";
          mark = `<b style="color:#1c6b34;margin-left:4px;">&#10003;</b>`;
        } else if (isWrong) {
          bg = "#fbdcdf";
          border = "#dc3545";
          mark = `<b style="color:#9b1c28;margin-left:4px;">&#10007;</b>`;
        }
        return `<div style="display:flex;align-items:flex-start;padding:2px 6px;border:1px solid ${border};background:${bg};border-radius:4px;">
          <b style="flex:none;width:16px;">${String.fromCharCode(65 + j)}.</b>
          <span style="flex:1;min-width:0;word-break:break-word;">${escapeHtml(text)}</span>${mark}
        </div>`;
      })
      .join("");

    const layout = short
      ? "display:grid;grid-template-columns:1fr 1fr;gap:3px 5px;"
      : "display:flex;flex-direction:column;gap:3px;";

    return `<div style="width:${COL_W}px;box-sizing:border-box;padding:0 0 7px;margin:0 0 7px;border-bottom:1px dashed #e0d8c6;font-family:${FONT};font-size:11.5px;line-height:1.35;color:#1e3b2f;">
      <div style="font-weight:700;font-size:12px;margin-bottom:4px;word-break:break-word;">${i + 1}. ${escapeHtml(q.question)}</div>
      <div style="${layout}">${opts}</div>
    </div>`;
  }

  function headerHtml() {
    return `<div style="width:${PAGE_W - PAD_X * 2}px;box-sizing:border-box;border-bottom:3px solid #1e3b2f;padding-bottom:7px;margin-bottom:10px;font-family:${FONT};">
      <div style="font-size:18px;font-weight:700;color:#1e3b2f;">${escapeHtml(examTitle)}</div>
      <div style="margin-top:3px;font-size:11.5px;color:#4a5640;">
        <b>${escapeHtml(result.name)}</b> &bull; ${escapeHtml(result.class)} &bull; Set ${escapeHtml(result.set)} &bull;
        Score <b>${result.score.toFixed(2)}/${result.totalMarks}</b> (${result.percentage.toFixed(1)}%) &bull;
        Correct ${result.correct} &bull; Wrong ${result.wrong} &bull; Unanswered ${result.unanswered}
      </div>
      <div style="margin-top:3px;font-size:10.5px;color:#5d6a4f;">
        <b style="color:#1c6b34;">&#10003; green</b> = correct answer &nbsp;
        <b style="color:#9b1c28;">&#10007; red</b> = your wrong answer
      </div>
    </div>`;
  }

  /* ---------- measure, then pack into columns and pages ---------- */
  function paginate(stage) {
    const probe = document.createElement("div");
    probe.style.cssText = `position:absolute;top:0;left:0;width:${COL_W}px;`;
    stage.appendChild(probe);
    const blocks = questions.map((q, i) => {
      const html = questionHtml(q, i);
      probe.innerHTML = html;
      return { html, h: probe.firstElementChild.getBoundingClientRect().height + 7 };
    });

    const header = document.createElement("div");
    header.style.cssText = "position:absolute;top:0;left:0;";
    header.innerHTML = headerHtml();
    stage.appendChild(header);
    const headerH = header.firstElementChild.getBoundingClientRect().height + 10;
    stage.removeChild(header);
    stage.removeChild(probe);

    const fullH = PAGE_H - PAD_TOP - PAD_BOTTOM;
    const pages = [];
    let page = null;
    let col = 0;
    let used = 0;

    const newPage = () => {
      page = { cols: [[], []], avail: pages.length === 0 ? fullH - headerH : fullH };
      pages.push(page);
      col = 0;
      used = 0;
    };
    newPage();

    blocks.forEach((b) => {
      if (used + b.h > page.avail && page.cols[col].length) {
        if (col === 0) {
          col = 1;
          used = 0;
        } else {
          newPage();
        }
      }
      page.cols[col].push(b.html);
      used += b.h;
    });
    return pages;
  }

  function pageElement(page, index, total) {
    const el = document.createElement("div");
    el.style.cssText = `position:relative;width:${PAGE_W}px;height:${PAGE_H}px;box-sizing:border-box;padding:${PAD_TOP}px ${PAD_X}px ${PAD_BOTTOM}px;background:#fff;overflow:hidden;`;
    const cols = page.cols
      .map(
        (c) =>
          `<div style="width:${COL_W}px;flex:none;">${c.join("")}</div>`,
      )
      .join("");
    el.innerHTML =
      (index === 0 ? headerHtml() : "") +
      `<div style="display:flex;gap:${COL_GAP}px;align-items:flex-start;">${cols}</div>
       <div style="position:absolute;left:0;right:0;bottom:14px;text-align:center;font-family:${FONT};font-size:10px;color:#6b7a5a;">
         ${escapeHtml(examTitle)} &bull; Page ${index + 1} of ${total}
       </div>`;
    return el;
  }

  /* ---------- download ---------- */
  btn.addEventListener("click", async () => {
    const jsPDF = window.jspdf && window.jspdf.jsPDF;
    if (!jsPDF || typeof html2canvas === "undefined") {
      showNotification(
        "The PDF tool could not load. Check your internet connection and try again.",
      );
      return;
    }
    if (!result) return;

    const label = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Preparing PDF\u2026';

    const scrollY = window.scrollY;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });

    // Cover the page while the PDF pages are drawn behind it
    const overlay = document.createElement("div");
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:99999;background:rgba(20,40,31,.94);color:#fff;display:flex;align-items:center;justify-content:center;font:600 18px system-ui,sans-serif;";
    overlay.innerHTML = '<span id="pdf-progress">Preparing your PDF\u2026</span>';
    const stage = document.createElement("div");
    stage.style.cssText = `position:absolute;top:0;left:0;width:${PAGE_W}px;z-index:1;background:#fff;`;
    document.body.append(stage, overlay);

    try {
      // Make sure the Bangla font is loaded before measuring and drawing
      try {
        await Promise.all([
          document.fonts.load('12px "AdorshoLipi"', "\u0985\u09BE"),
          document.fonts.load('bold 12px "AdorshoLipi"', "\u0985\u09BE"),
        ]);
        await document.fonts.ready;
      } catch (e) {
        /* fall back to the system font */
      }
      const pages = paginate(stage);
      const pdf = new jsPDF({
        unit: "mm",
        format: "a4",
        orientation: "portrait",
        compress: true,
      });
      pdf.setProperties({ title: examTitle });

      for (let i = 0; i < pages.length; i++) {
        document.getElementById("pdf-progress").textContent =
          `Preparing your PDF\u2026 page ${i + 1} of ${pages.length}`;
        const el = pageElement(pages[i], i, pages.length);
        stage.innerHTML = "";
        stage.appendChild(el);
        const canvas = await html2canvas(el, {
          scale: 2,
          backgroundColor: "#ffffff",
          useCORS: true,
          scrollX: 0,
          scrollY: 0,
        });
        if (i > 0) pdf.addPage();
        pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, 210, 297);
      }

      pdf.save(`Taufiq English.${safe(examTitle)}.pdf`);
    } catch (err) {
      console.error("PDF failed:", err);
      showNotification("Could not create the PDF. Please try again.");
    } finally {
      overlay.remove();
      stage.remove();
      window.scrollTo({ top: scrollY, left: 0, behavior: "instant" });
      btn.disabled = false;
      btn.innerHTML = label;
    }
  });
})();
