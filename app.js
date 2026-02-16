const fileInput = document.getElementById("fileInput");
const uploadArea = document.getElementById("uploadArea");
const previewWrapper = document.getElementById("previewWrapper");
const imagePreview = document.getElementById("imagePreview");
const promptInput = document.getElementById("promptInput");
const analyzeBtn = document.getElementById("analyzeBtn");
const resetBtn = document.getElementById("resetBtn");
const statusMessage = document.getElementById("statusMessage");
const resultsCard = document.getElementById("resultsCard");
const resultsContent = document.getElementById("resultsContent");
const analysisCanvas = document.getElementById("analysisCanvas");

let loadedImage = null;

// ---------- File handling ----------

uploadArea.addEventListener("click", () => fileInput.click());

uploadArea.addEventListener("dragover", (e) => {
  e.preventDefault();
  uploadArea.classList.add("dragover");
});

uploadArea.addEventListener("dragleave", () => {
  uploadArea.classList.remove("dragover");
});

uploadArea.addEventListener("drop", (e) => {
  e.preventDefault();
  uploadArea.classList.remove("dragover");
  const file = e.dataTransfer.files[0];
  if (file && file.type.startsWith("image/")) {
    handleFile(file);
  } else {
    setStatus("Please drop an image file.", true);
  }
});

fileInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (file) handleFile(file);
});

function handleFile(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.crossOrigin = "anonymous"; // important for canvas on GitHub Pages
    img.onload = () => {
      loadedImage = img;
      imagePreview.innerHTML = "";
      imagePreview.appendChild(img);
      previewWrapper.classList.add("active");
      setStatus("Image loaded. Add a description and click Analyze.");
      resultsCard.classList.remove("active");
      resultsContent.textContent = "";
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function setStatus(msg, isError = false) {
  statusMessage.textContent = msg || "";
  statusMessage.style.color = isError ? "#f97373" : "#9ca3af";
}

// ---------- Main flow ----------

analyzeBtn.addEventListener("click", () => {
  if (!loadedImage) {
    setStatus("Upload an image first.", true);
    return;
  }
  const prompt = (promptInput.value || "").trim();
  if (!prompt) {
    setStatus("Describe what you want to build.", true);
    return;
  }

  analyzeBtn.disabled = true;
  setStatus("Analyzing image…");

  setTimeout(() => {
    try {
      const analysis = analyzeImage(loadedImage);
      const plan = generatePlan(prompt, analysis);
      resultsContent.textContent = plan;
      resultsCard.classList.add("active");
      setStatus("Done.");
    } catch (err) {
      console.error(err);
      setStatus("Something went wrong during analysis.", true);
    } finally {
      analyzeBtn.disabled = false;
    }
  }, 50);
});

resetBtn.addEventListener("click", () => {
  loadedImage = null;
  fileInput.value = "";
  imagePreview.innerHTML = "";
  previewWrapper.classList.remove("active");
  promptInput.value = "";
  resultsContent.textContent = "";
  resultsCard.classList.remove("active");
  setStatus("");
});

// ---------- Image analysis (heuristics) ----------

function analyzeImage(img) {
  const canvas = analysisCanvas;
  const ctx = canvas.getContext("2d");

  const maxSide = 320;
  const scale = Math.min(maxSide / img.width, maxSide / img.height, 1);
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);

  canvas.width = w;
  canvas.height = h;
  ctx.drawImage(img, 0, 0, w, h);

  let imageData;
  try {
    imageData = ctx.getImageData(0, 0, w, h);
  } catch (e) {
    console.error("Canvas read failed:", e);
    throw new Error("Unable to analyze this image (canvas blocked).");
  }

  const colors = extractColors(imageData);
  const shapes = estimateShapes(w, h, colors.counts);

  return {
    colors: colors.list,
    shapes: Object.keys(shapes),
    counts: shapes,
  };
}

function extractColors(imageData) {
  const data = imageData.data;
  const buckets = {};
  const step = 4 * 4; // sample every 4 pixels

  for (let i = 0; i < data.length; i += step) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const key = `${Math.round(r / 32) * 32},${Math.round(g / 32) * 32},${Math.round(
      b / 32
    ) * 32}`;
    buckets[key] = (buckets[key] || 0) + 1;
  }

  const sorted = Object.entries(buckets)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const names = [];
  const counts = {};

  for (const [rgb, count] of sorted) {
    const [r, g, b] = rgb.split(",").map(Number);
    const name = mapColor(r, g, b);
    if (!names.includes(name)) names.push(name);
    counts[name] = (counts[name] || 0) + count;
  }

  return { list: names, counts };
}

function mapColor(r, g, b) {
  if (r > 180 && g < 80 && b < 80) return "red";
  if (r < 80 && g < 80 && b > 150) return "blue";
  if (r > 180 && g > 180 && b < 80) return "yellow";
  if (r < 80 && g > 120 && b < 80) return "green";
  if (r > 200 && g > 200 && b > 200) return "white";
  if (r < 60 && g < 60 && b < 60) return "black";
  if (r > 150 && g > 120 && b > 90) return "tan";
  if (r > 120 && g > 60 && b < 60) return "orange";
  return "mixed";
}

function estimateShapes(w, h, colorCounts) {
  const area = w * h;
  const diversity = Object.keys(colorCounts).length || 1;
  const base = Math.max(
    8,
    Math.round((area / 8000) * (1 + diversity * 0.2))
  );

  const shapes = [
    "2x4 brick",
    "2x3 brick",
    "2x2 brick",
    "1x2 brick",
    "1x1 brick",
    "plate",
    "tile",
    "slope",
    "curved slope",
    "round brick",
    "wedge",
    "technic pin",
  ];

  const out = {};
  let remaining = base;

  for (let i = 0; i < shapes.length; i++) {
    const weight = i < 4 ? 1.4 : i < 8 ? 0.9 : 0.5;
    const count = Math.max(
      0,
      Math.round((base / shapes.length) * weight)
    );
    out[shapes[i]] = count;
    remaining -= count;
  }

  if (remaining > 0) out["2x4 brick"] += remaining;

  return out;
}

// ---------- Plan generator ----------

function generatePlan(prompt, analysis) {
  const { colors, counts } = analysis;

  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const mainColors = colors.slice(0, 3).join(", ") || "mixed colors";

  const topShapes = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([s, c]) => `${s} × ${c}`);

  let out = "";

  out += `1. Overview of your LEGO pile\n`;
  out += `   • Estimated bricks: ~${total}\n`;
  out += `   • Dominant colors: ${mainColors}\n`;
  out += `   • Most available shapes:\n`;
  topShapes.forEach((s) => (out += `     - ${s}\n`));
  out += `\n`;

  out += `2. Build concept for: "${prompt}"\n`;
  out += `   We'll design a version using mostly what you already have.\n\n`;

  out += `3. Build strategy\n`;
  out += `   • Use large bricks for the core.\n`;
  out += `   • Use small bricks for shaping.\n`;
  out += `   • Use slopes/wedges for angles.\n`;
  out += `   • Use plates/tiles for finishing.\n\n`;

  out += `4. Step-by-step outline\n`;
  out += `   Step 1 – Base\n`;
  out += `     - Lay out the footprint using 2x4 and 2x3 bricks.\n\n`;

  out += `   Step 2 – Structure\n`;
  out += `     - Stack larger bricks to form the main body.\n`;
  out += `     - Fill gaps with 2x2 and 1x2 bricks.\n\n`;

  out += `   Step 3 – Details\n`;
  out += `     - Use 1x1 bricks for fine detail.\n`;
  out += `     - Use slopes and wedges for shaping.\n\n`;

  out += `   Step 4 – Finishing\n`;
  out += `     - Add plates and tiles to smooth surfaces.\n`;
  out += `     - Use round/curved pieces for accents.\n\n`;

  out += `5. Tips\n`;
  out += `   • Combine smaller bricks if you run out of big ones.\n`;
  out += `   • Use color patterns if you lack tiles.\n`;
  out += `   • Reinforce weak areas with overlapping bricks.\n`;

  return out;
}

