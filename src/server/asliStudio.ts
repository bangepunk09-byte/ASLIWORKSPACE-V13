import crypto from "crypto";
import { canAccessMiniStudioServer, type MiniStudioDeps } from "./miniStudio.js";

const VALID_MODULES = new Set(["graphic", "photo", "video", "presentation", "document", "email"]);
const VALID_ASSET_TYPES = new Set(["image", "video", "audio", "vector", "font", "document"]);

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

function cleanStr(val: any, maxLen = 160, fallback = ""): string {
  if (typeof val !== "string") return fallback;
  return val.trim().slice(0, maxLen) || fallback;
}

function isSafeMediaUrl(raw: any): boolean {
  if (typeof raw !== "string") return false;
  const s = raw.trim();
  if (!s || s.length > 2048) return false;
  if (/^\/api\/files\/[a-zA-Z0-9_-]{3,120}(\?room=[a-z0-9-]+)?$/i.test(s)) return true;
  if (/^\/assets\/[a-zA-Z0-9_./-]{2,200}$/i.test(s)) return true;
  if (/^https:\/\/[^\s"'<>]+$/i.test(s)) return true;
  return false;
}

function getDefaultBrandKit(workspaceName: string) {
  return {
    brand_name: workspaceName || "ASLISPACE",
    tagline: "Precision Creative Ecosystem",
    colors: [
      { id: "clr_navy", name: "Deep Navy", hex: "#0F172A" },
      { id: "clr_red", name: "ASLISPACE Red", hex: "#FF5364" },
      { id: "clr_slate", name: "Slate Ink", hex: "#334155" },
      { id: "clr_muted", name: "Cool Gray", hex: "#64748B" },
      { id: "clr_bg", name: "Canvas Off-White", hex: "#F5F7FB" },
      { id: "clr_white", name: "Pure Surface", hex: "#FFFFFF" },
    ],
    fonts: [
      { id: "fnt_display", role: "Heading / Display", family: "DM Sans", weight: 700 },
      { id: "fnt_body", role: "Body Copy", family: "DM Sans", weight: 400 },
      { id: "fnt_accent", role: "Editorial Accent", family: "Plus Jakarta Sans", weight: 600 },
    ],
    logos: [
      {
        id: "logo_asli_mark",
        name: "ASLISPACE Primary Mark",
        url: "/assets/aistudio/Asset_1_2x_7df3eec2.png",
        variant: "dark",
      },
    ],
    custom_fonts: [],
    updated_at: new Date().toISOString(),
  };
}

function getDefaultFolders() {
  const now = new Date().toISOString();
  return [
    { id: "fld_campaigns", name: "Kampanye & Sosial Media", scope: "projects", created_at: now },
    { id: "fld_brand", name: "Brand & Korporat", scope: "projects", created_at: now },
    { id: "fld_media", name: "Aset Visual & Foto", scope: "assets", created_at: now },
  ];
}

function getDefaultStudioConfig() {
  return {
    hero_eyebrow: "Mulai Membuat",
    hero_title: "Desain, Edit Foto, dalam Satu Editor",
    hero_subtitle: "Buat desain visual, edit dan retouch foto, atur compositing, hingga export—semua dalam satu workspace.",
    hero_banner_url: "",
    studio_logo_url: "",
    updated_at: new Date().toISOString(),
  };
}

function ensureAsliStudioCollections(db: any) {
  let dirty = false;
  if (!Array.isArray(db.asli_studio_projects)) {
    db.asli_studio_projects = [];
    dirty = true;
  }
  if (!Array.isArray(db.asli_studio_templates)) {
    db.asli_studio_templates = [];
    dirty = true;
  }
  if (!Array.isArray(db.asli_studio_folders) || db.asli_studio_folders.length === 0) {
    db.asli_studio_folders = getDefaultFolders();
    dirty = true;
  }
  if (!Array.isArray(db.asli_studio_assets)) {
    db.asli_studio_assets = [];
    dirty = true;
  }
  if (!db.asli_studio_brand_kit || typeof db.asli_studio_brand_kit !== "object") {
    db.asli_studio_brand_kit = getDefaultBrandKit(db?.workspace?.name || "ASLISPACE");
    dirty = true;
  }
  if (!Array.isArray(db.asli_studio_exports)) {
    db.asli_studio_exports = [];
    dirty = true;
  }
  if (!db.asli_studio_config || typeof db.asli_studio_config !== "object") {
    db.asli_studio_config = getDefaultStudioConfig();
    dirty = true;
  }
  return dirty;
}

export interface AsliStudioBannerOverride {
  hero_eyebrow?: string;
  hero_title?: string;
  hero_subtitle?: string;
  hero_banner_url?: string;
}

export function registerAsliStudioRoutes(
  app: any,
  deps: MiniStudioDeps & { getPlatformStudioBanner?: () => AsliStudioBannerOverride }
) {
  const { db, getReqUser, sanitizeUser, saveDbToFile, createAuditLog, getPlatformStudioBanner } = deps;

  const mergeEffectiveStudioConfig = (rawCfg: any) => {
    const base = { ...getDefaultStudioConfig(), ...(rawCfg || {}) };
    const platformBanner = typeof getPlatformStudioBanner === "function" ? getPlatformStudioBanner() : null;
    if (platformBanner && typeof platformBanner === "object") {
      if (typeof platformBanner.hero_eyebrow === "string" && platformBanner.hero_eyebrow.trim()) {
        base.hero_eyebrow = platformBanner.hero_eyebrow.trim();
      }
      if (typeof platformBanner.hero_title === "string" && platformBanner.hero_title.trim()) {
        base.hero_title = platformBanner.hero_title.trim();
      }
      if (typeof platformBanner.hero_subtitle === "string" && platformBanner.hero_subtitle.trim()) {
        base.hero_subtitle = platformBanner.hero_subtitle.trim();
      }
      if (typeof platformBanner.hero_banner_url === "string") {
        base.hero_banner_url = platformBanner.hero_banner_url.trim();
      }
    }
    return base;
  };

  const requireStudioUser = (req: any, res: any) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) {
      res.status(401).json({ detail: "Unauthorized" });
      return null;
    }
    if (!canAccessMiniStudioServer(reqUser, db)) {
      res.status(403).json({
        detail: "Akses ditolak. ASLI Studio hanya tersedia bagi anggota yang memiliki izin akses Studio.",
      });
      return null;
    }
    if (ensureAsliStudioCollections(db)) {
      saveDbToFile(false);
    }
    return reqUser;
  };

  const canAccessStudioProject = (proj: any, reqUser: any): boolean => {
    if (!proj || !reqUser?.user_id) return false;
    const vis = proj?.share_settings?.visibility || "workspace";
    if (vis === "private") {
      return proj.created_by === reqUser.user_id;
    }
    return true;
  };

  app.get("/api/asli-studio/bootstrap", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const aiEndpointConfigured = Boolean(
      process.env.ASLI_STUDIO_AI_IMAGE_ENDPOINT && process.env.ASLI_STUDIO_AI_IMAGE_KEY
    );

    const buildProjectMiniPreview = (p: any) => {
      if (p?.thumbnail_meta?.preview_url) return null;
      const artboards = Array.isArray(p?.data?.artboards) ? p.data.artboards : [];
      const firstAb = artboards[0];
      if (!firstAb || !firstAb.width || !firstAb.height) return null;
      const rawNodes = Array.isArray(p?.data?.nodes) ? p.data.nodes : [];
      const nodes = rawNodes
        .filter((n: any) => n && n.artboardId === firstAb.id && !n.hidden)
        .slice(0, 40)
        .map((n: any) => {
          const safeSrc =
            typeof n.src === "string" && n.src.length <= 280000 ? n.src : undefined;
          return {
            id: n.id,
            type: n.type,
            x: n.x || 0,
            y: n.y || 0,
            width: n.width || 0,
            height: n.height || 0,
            rotation: n.rotation || 0,
            opacity: n.opacity ?? 1,
            fill: n.fill,
            strokeColor: n.strokeColor,
            strokeWidth: n.strokeWidth,
            cornerRadius: n.cornerRadius,
            text: typeof n.text === "string" ? n.text.slice(0, 220) : undefined,
            fontSize: n.fontSize,
            fontWeight: n.fontWeight,
            fontFamily: n.fontFamily,
            fontStyle: n.fontStyle,
            textAlign: n.textAlign,
            lineHeight: n.lineHeight,
            letterSpacing: n.letterSpacing,
            textTransform: n.textTransform,
            textBgColor: n.textBgColor,
            src: safeSrc,
            svgBody: typeof n.svgBody === "string" && n.svgBody.length <= 8000 ? n.svgBody : undefined,
            svgViewBox: n.svgViewBox,
            flipX: Boolean(n.flipX),
            flipY: Boolean(n.flipY),
          };
        });
      return {
        artboard: {
          width: firstAb.width,
          height: firstAb.height,
          background: firstAb.background,
        },
        nodes,
      };
    };

    const projects = (db.asli_studio_projects || [])
      .filter((p: any) => canAccessStudioProject(p, reqUser))
      .map((p: any) => ({
      id: p.id,
      name: p.name,
      module: p.module,
      folder_id: p.folder_id || null,
      starred: Boolean(p.starred),
      trashed: Boolean(p.trashed),
      trashed_at: p.trashed_at || null,
      thumbnail_meta: p.thumbnail_meta || null,
      mini_preview: buildProjectMiniPreview(p),
      share_settings: p.share_settings || { visibility: "workspace", allow_comments: true },
      versions_count: Array.isArray(p.versions) ? p.versions.length : 0,
      comments_count: Array.isArray(p.comments) ? p.comments.length : 0,
      created_by: p.created_by || null,
      updated_by: p.updated_by || null,
      created_at: p.created_at,
      updated_at: p.updated_at,
    }));

    const hasValidMediaUrl = (rawUrl: any): boolean => {
      const s = String(rawUrl || "").trim();
      if (!s) return false;
      const m = s.match(/^\/api\/files\/([^/?#]+)/);
      if (m) {
        const fid = decodeURIComponent(m[1]);
        if (!fid || fid === "undefined" || fid === "null") return false;
        if (db?.files && typeof db.files === "object" && !db.files[fid]) {
          return false;
        }
      }
      return true;
    };

    const validAssets = (db.asli_studio_assets || []).filter((a: any) => a && hasValidMediaUrl(a.url));
    if (Array.isArray(db.asli_studio_assets) && validAssets.length !== db.asli_studio_assets.length) {
      db.asli_studio_assets = validAssets;
      saveDbToFile(false);
    }

    const rawKit = db.asli_studio_brand_kit || { brand_name: "ASLISPACE", colors: [], fonts: [], logos: [] };
    const safeBrandKit = {
      ...rawKit,
      logos: Array.isArray(rawKit.logos) ? rawKit.logos.filter((lg: any) => lg && hasValidMediaUrl(lg.url)) : [],
    };

    const rawCfg = mergeEffectiveStudioConfig(db.asli_studio_config);
    if (
      rawCfg.hero_banner_url &&
      !/^\/api\/platform-branding\/file\//.test(rawCfg.hero_banner_url) &&
      !hasValidMediaUrl(rawCfg.hero_banner_url)
    ) {
      rawCfg.hero_banner_url = "";
    }
    if (rawCfg.studio_logo_url && !hasValidMediaUrl(rawCfg.studio_logo_url)) rawCfg.studio_logo_url = "";

    res.json({
      user: sanitizeUser(reqUser),
      workspace_name: db?.workspace?.name || "ASLISPACE",
      projects,
      custom_templates: db.asli_studio_templates || [],
      folders: db.asli_studio_folders || [],
      assets: validAssets,
      brand_kit: safeBrandKit,
      studio_config: rawCfg,
      exports: (db.asli_studio_exports || []).slice(0, 40),
      ai_status: {
        configured: aiEndpointConfigured,
        provider: aiEndpointConfigured ? "External AI Image Service" : "Smart Studio Engine (Lokal)",
        message: aiEndpointConfigured
          ? "Layanan AI cloud terhubung dan siap digunakan."
          : "Smart AI Engine Lokal siap dipakai langsung untuk Hapus Background & Expand Gambar.",
      },
    });
  });

  app.patch("/api/asli-studio/config", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const current = {
      ...getDefaultStudioConfig(),
      ...(db.asli_studio_config || {}),
    };

    if (
      req.body?.hero_eyebrow !== undefined ||
      req.body?.hero_title !== undefined ||
      req.body?.hero_subtitle !== undefined ||
      req.body?.hero_banner_url !== undefined
    ) {
      // Hero banner is managed globally by Superpower Admin via Platform Owner Console.
      if (req.body?.studio_logo_url === undefined) {
        return res.status(403).json({
          detail: "Banner ASLI Studio hanya dapat diubah oleh Superpower Admin melalui Platform Owner Console.",
        });
      }
    }

    if (req.body?.studio_logo_url !== undefined) {
      const rawUrl = String(req.body.studio_logo_url || "").trim();
      if (rawUrl === "") {
        current.studio_logo_url = "";
      } else if (isSafeMediaUrl(rawUrl)) {
        current.studio_logo_url = rawUrl;
      } else {
        return res.status(400).json({ detail: "URL logo studio tidak valid." });
      }
    }

    current.updated_at = new Date().toISOString();
    db.asli_studio_config = current;
    saveDbToFile(false);
    createAuditLog?.(reqUser.user_id, "asli_studio_update_config");
    res.json(mergeEffectiveStudioConfig(current));
  });

  app.post("/api/asli-studio/ai-image", async (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const action = cleanStr(req.body?.action, 32).toLowerCase();
    if (action !== "remove_bg" && action !== "expand") {
      return res.status(400).json({ detail: "Aksi AI tidak valid. Gunakan remove_bg atau expand." });
    }
    const prompt = cleanStr(req.body?.prompt, 400, "");
    const aspectRatio = cleanStr(req.body?.aspect_ratio, 20, "4:5");
    const imageUrl = typeof req.body?.image_url === "string" ? req.body.image_url.trim() : "";

    if (!imageUrl || imageUrl.length > 10 * 1024 * 1024) {
      return res.status(400).json({ detail: "Sumber gambar tidak valid." });
    }

    const endpoint = process.env.ASLI_STUDIO_AI_IMAGE_ENDPOINT;
    const apiKey = process.env.ASLI_STUDIO_AI_IMAGE_KEY;

    if (endpoint && apiKey) {
      try {
        const parsedEndpoint = new URL(endpoint);
        if (parsedEndpoint.protocol !== "https:") {
          return res.status(400).json({ detail: "Endpoint AI harus menggunakan HTTPS." });
        }
        const upstreamRes = await fetch(parsedEndpoint.toString(), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            action,
            prompt,
            aspect_ratio: aspectRatio,
            image_url: isSafeMediaUrl(imageUrl) ? imageUrl : undefined,
            image_data_url: imageUrl.startsWith("data:image/") ? imageUrl : undefined,
          }),
          signal: AbortSignal.timeout(30000),
        });
        if (upstreamRes.ok) {
          const payload: any = await upstreamRes.json();
          if (payload?.data_url || payload?.url) {
            return res.json({
              mode: "cloud",
              data_url: payload.data_url || null,
              url: isSafeMediaUrl(payload.url) ? payload.url : null,
              message: action === "remove_bg" ? "Background dihapus via layanan AI." : "Gambar diperluas via layanan AI.",
            });
          }
        }
      } catch (err) {
        console.warn("External AI image endpoint fallback to local engine:", err);
      }
    }

    return res.json({
      mode: "local",
      action,
      prompt,
      aspect_ratio: aspectRatio,
      message:
        action === "remove_bg"
          ? "Diproses dengan Smart Cutout Engine."
          : "Diproses dengan Smart Outpaint Engine.",
    });
  });

  app.get("/api/asli-studio/projects/:id", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const project = (db.asli_studio_projects || []).find((p: any) => p.id === req.params.id);
    if (!project) {
      return res.status(404).json({ detail: "Project tidak ditemukan." });
    }
    if (!canAccessStudioProject(project, reqUser)) {
      return res.status(403).json({ detail: "Project ini bersifat privat dan hanya dapat diakses oleh pembuatnya." });
    }
    res.json(project);
  });

  app.post("/api/asli-studio/projects", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const moduleType = cleanStr(req.body?.module, 32).toLowerCase();
    if (!VALID_MODULES.has(moduleType)) {
      return res.status(400).json({ detail: "Modul studio tidak valid." });
    }
    const name = cleanStr(req.body?.name, 140, "Project Tanpa Judul");
    const folderId = req.body?.folder_id ? cleanStr(req.body.folder_id, 80) : null;
    const rawData = req.body?.data ?? {};
    const serializedSize = JSON.stringify(rawData).length;
    if (serializedSize > 8 * 1024 * 1024) {
      return res.status(413).json({ detail: "Ukuran data project melebihi batas 8MB." });
    }

    const now = new Date().toISOString();
    const project = {
      id: makeId("proj"),
      name,
      module: moduleType,
      folder_id: folderId,
      starred: false,
      trashed: false,
      trashed_at: null,
      data: rawData,
      thumbnail_meta: req.body?.thumbnail_meta && typeof req.body.thumbnail_meta === "object"
        ? req.body.thumbnail_meta
        : null,
      versions: [
        {
          id: makeId("ver"),
          label: "Versi Awal",
          saved_by: reqUser.name || reqUser.email || "User",
          saved_at: now,
          data: rawData,
        },
      ],
      comments: [],
      share_settings: {
        visibility: "workspace",
        allow_comments: true,
        share_token: crypto.randomBytes(8).toString("hex"),
      },
      created_by: reqUser.user_id,
      updated_by: reqUser.user_id,
      created_by_name: reqUser.name || "Pengguna",
      created_at: now,
      updated_at: now,
    };

    db.asli_studio_projects.unshift(project);
    saveDbToFile(false);
    createAuditLog?.(reqUser.user_id, `asli_studio_create_project:${project.id}:${moduleType}`);
    res.status(201).json(project);
  });

  app.patch("/api/asli-studio/projects/:id", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const idx = (db.asli_studio_projects || []).findIndex((p: any) => p.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ detail: "Project tidak ditemukan." });
    }
    const proj = db.asli_studio_projects[idx];
    if (!canAccessStudioProject(proj, reqUser)) {
      return res.status(403).json({ detail: "Anda tidak memiliki izin untuk mengubah project privat ini." });
    }

    if (typeof req.body?.name === "string") {
      proj.name = cleanStr(req.body.name, 140, proj.name);
    }
    if (req.body?.folder_id !== undefined) {
      proj.folder_id = req.body.folder_id ? cleanStr(req.body.folder_id, 80) : null;
    }
    if (typeof req.body?.starred === "boolean") {
      proj.starred = req.body.starred;
    }
    if (typeof req.body?.trashed === "boolean") {
      proj.trashed = req.body.trashed;
      proj.trashed_at = req.body.trashed ? new Date().toISOString() : null;
    }
    if (req.body?.thumbnail_meta && typeof req.body.thumbnail_meta === "object") {
      proj.thumbnail_meta = req.body.thumbnail_meta;
    }
    if (req.body?.share_settings && typeof req.body.share_settings === "object") {
      const vis = ["private", "workspace", "link"].includes(req.body.share_settings.visibility)
        ? req.body.share_settings.visibility
        : proj.share_settings?.visibility || "workspace";
      proj.share_settings = {
        ...(proj.share_settings || {}),
        visibility: vis,
        allow_comments: Boolean(req.body.share_settings.allow_comments ?? true),
      };
    }
    if (req.body?.data !== undefined) {
      const serializedSize = JSON.stringify(req.body.data).length;
      if (serializedSize > 8 * 1024 * 1024) {
        return res.status(413).json({ detail: "Ukuran data project melebihi batas 8MB." });
      }
      proj.data = req.body.data;
    }
    proj.updated_by = reqUser.user_id;
    proj.updated_at = new Date().toISOString();

    saveDbToFile(false);
    res.json(proj);
  });

  app.post("/api/asli-studio/projects/:id/duplicate", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const source = (db.asli_studio_projects || []).find((p: any) => p.id === req.params.id);
    if (!source) {
      return res.status(404).json({ detail: "Project tidak ditemukan." });
    }
    if (!canAccessStudioProject(source, reqUser)) {
      return res.status(403).json({ detail: "Anda tidak memiliki izin untuk menduplikasi project privat ini." });
    }
    const now = new Date().toISOString();
    const copy = {
      ...JSON.parse(JSON.stringify(source)),
      id: makeId("proj"),
      name: `${source.name} (Salinan)`.slice(0, 140),
      starred: false,
      trashed: false,
      trashed_at: null,
      created_by: reqUser.user_id,
      updated_by: reqUser.user_id,
      created_at: now,
      updated_at: now,
    };
    db.asli_studio_projects.unshift(copy);
    saveDbToFile(false);
    res.status(201).json(copy);
  });

  app.delete("/api/asli-studio/projects/:id", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const permanent = String(req.query.permanent || "") === "true";
    const idx = (db.asli_studio_projects || []).findIndex((p: any) => p.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ detail: "Project tidak ditemukan." });
    }
    if (!canAccessStudioProject(db.asli_studio_projects[idx], reqUser)) {
      return res.status(403).json({ detail: "Anda tidak memiliki izin untuk menghapus project privat ini." });
    }
    if (permanent || db.asli_studio_projects[idx].trashed) {
      db.asli_studio_projects.splice(idx, 1);
    } else {
      db.asli_studio_projects[idx].trashed = true;
      db.asli_studio_projects[idx].trashed_at = new Date().toISOString();
    }
    saveDbToFile(false);
    res.json({ ok: true });
  });

  app.post("/api/asli-studio/projects/:id/versions", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const proj = (db.asli_studio_projects || []).find((p: any) => p.id === req.params.id);
    if (!proj) return res.status(404).json({ detail: "Project tidak ditemukan." });
    if (!canAccessStudioProject(proj, reqUser)) {
      return res.status(403).json({ detail: "Anda tidak memiliki izin untuk menyimpan versi project privat ini." });
    }

    const label = cleanStr(req.body?.label, 80, `Snapshot ${new Date().toLocaleTimeString("id-ID")}`);
    const snap = {
      id: makeId("ver"),
      label,
      saved_by: reqUser.name || "Pengguna",
      saved_at: new Date().toISOString(),
      data: req.body?.data ?? proj.data,
    };
    if (!Array.isArray(proj.versions)) proj.versions = [];
    proj.versions.unshift(snap);
    if (proj.versions.length > 15) proj.versions = proj.versions.slice(0, 15);
    saveDbToFile(false);
    res.status(201).json({ version: snap, versions: proj.versions });
  });

  app.post("/api/asli-studio/projects/:id/comments", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const proj = (db.asli_studio_projects || []).find((p: any) => p.id === req.params.id);
    if (!proj) return res.status(404).json({ detail: "Project tidak ditemukan." });
    if (!canAccessStudioProject(proj, reqUser)) {
      return res.status(403).json({ detail: "Anda tidak memiliki izin untuk mengakses project privat ini." });
    }
    if (proj.share_settings?.allow_comments === false && proj.created_by !== reqUser.user_id) {
      return res.status(403).json({ detail: "Komentar dinonaktifkan untuk project ini." });
    }

    const text = cleanStr(req.body?.text, 800);
    if (!text) return res.status(400).json({ detail: "Isi komentar tidak boleh kosong." });

    const comment = {
      id: makeId("cmt"),
      text,
      author_id: reqUser.user_id,
      author_name: reqUser.name || "Pengguna",
      author_avatar: reqUser.avatar_url || null,
      resolved: false,
      created_at: new Date().toISOString(),
    };
    if (!Array.isArray(proj.comments)) proj.comments = [];
    proj.comments.unshift(comment);
    saveDbToFile(false);
    res.status(201).json({ comment, comments: proj.comments });
  });

  // Templates (custom saved/published templates)
  app.post("/api/asli-studio/templates", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const moduleType = cleanStr(req.body?.module, 32).toLowerCase();
    if (!VALID_MODULES.has(moduleType)) {
      return res.status(400).json({ detail: "Modul template tidak valid." });
    }
    const tpl = {
      id: makeId("tpl"),
      name: cleanStr(req.body?.name, 120, "Template Kustom"),
      module: moduleType,
      category: cleanStr(req.body?.category, 64, "Kustom"),
      description: cleanStr(req.body?.description, 240, "Template tersimpan dari project ASLI Studio"),
      accent: cleanStr(req.body?.accent, 24, "#0F172A"),
      data: req.body?.data ?? {},
      is_custom: true,
      created_by: reqUser.user_id,
      created_by_name: reqUser.name || "Pengguna",
      created_at: new Date().toISOString(),
    };
    db.asli_studio_templates.unshift(tpl);
    saveDbToFile(false);
    res.status(201).json(tpl);
  });

  app.delete("/api/asli-studio/templates/:id", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const idx = (db.asli_studio_templates || []).findIndex((t: any) => t.id === req.params.id);
    if (idx === -1) return res.status(404).json({ detail: "Template tidak ditemukan." });
    db.asli_studio_templates.splice(idx, 1);
    saveDbToFile(false);
    res.json({ ok: true });
  });

  // Folders
  app.post("/api/asli-studio/folders", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const name = cleanStr(req.body?.name, 80);
    if (!name) return res.status(400).json({ detail: "Nama folder wajib diisi." });
    const scope = req.body?.scope === "assets" ? "assets" : "projects";
    const folder = {
      id: makeId("fld"),
      name,
      scope,
      created_by: reqUser.user_id,
      created_at: new Date().toISOString(),
    };
    db.asli_studio_folders.push(folder);
    saveDbToFile(false);
    res.status(201).json(folder);
  });

  app.delete("/api/asli-studio/folders/:id", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const idx = (db.asli_studio_folders || []).findIndex((f: any) => f.id === req.params.id);
    if (idx === -1) return res.status(404).json({ detail: "Folder tidak ditemukan." });
    const [removed] = db.asli_studio_folders.splice(idx, 1);
    for (const p of db.asli_studio_projects || []) {
      if (p.folder_id === removed.id) p.folder_id = null;
    }
    for (const a of db.asli_studio_assets || []) {
      if (a.folder_id === removed.id) a.folder_id = null;
    }
    saveDbToFile(false);
    res.json({ ok: true });
  });

  // Asset Library
  app.post("/api/asli-studio/assets", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const url = cleanStr(req.body?.url, 2048);
    if (!isSafeMediaUrl(url)) {
      return res.status(400).json({ detail: "URL aset tidak valid atau tidak diizinkan." });
    }
    const type = cleanStr(req.body?.type, 24, "image").toLowerCase();
    const asset = {
      id: makeId("ast"),
      name: cleanStr(req.body?.name, 140, "Aset Tanpa Nama"),
      type: VALID_ASSET_TYPES.has(type) ? type : "image",
      category: cleanStr(req.body?.category, 60, "Umum"),
      folder_id: req.body?.folder_id ? cleanStr(req.body.folder_id, 80) : null,
      url,
      mime_type: cleanStr(req.body?.mime_type, 80, "application/octet-stream"),
      size: Number(req.body?.size) || 0,
      starred: false,
      created_by: reqUser.user_id,
      created_at: new Date().toISOString(),
    };
    db.asli_studio_assets.unshift(asset);
    saveDbToFile(false);
    res.status(201).json(asset);
  });

  app.patch("/api/asli-studio/assets/:id", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const asset = (db.asli_studio_assets || []).find((a: any) => a.id === req.params.id);
    if (!asset) return res.status(404).json({ detail: "Aset tidak ditemukan." });
    if (typeof req.body?.name === "string") asset.name = cleanStr(req.body.name, 140, asset.name);
    if (typeof req.body?.starred === "boolean") asset.starred = req.body.starred;
    if (req.body?.folder_id !== undefined) {
      asset.folder_id = req.body.folder_id ? cleanStr(req.body.folder_id, 80) : null;
    }
    saveDbToFile(false);
    res.json(asset);
  });

  app.delete("/api/asli-studio/assets/:id", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const idx = (db.asli_studio_assets || []).findIndex((a: any) => a.id === req.params.id);
    if (idx === -1) return res.status(404).json({ detail: "Aset tidak ditemukan." });
    db.asli_studio_assets.splice(idx, 1);
    saveDbToFile(false);
    res.json({ ok: true });
  });

  // Brand Kit
  app.patch("/api/asli-studio/brand-kit", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const kit = db.asli_studio_brand_kit || getDefaultBrandKit(db?.workspace?.name || "ASLISPACE");
    if (typeof req.body?.brand_name === "string") {
      kit.brand_name = cleanStr(req.body.brand_name, 100, kit.brand_name);
    }
    if (typeof req.body?.tagline === "string") {
      kit.tagline = cleanStr(req.body.tagline, 160, kit.tagline);
    }
    if (Array.isArray(req.body?.colors)) {
      kit.colors = req.body.colors.slice(0, 24).map((c: any) => ({
        id: cleanStr(c.id, 40) || makeId("clr"),
        name: cleanStr(c.name, 60, "Brand Color"),
        hex: /^#[0-9a-fA-F]{3,8}$/.test(String(c.hex || "")) ? String(c.hex) : "#0F172A",
      }));
    }
    if (Array.isArray(req.body?.fonts)) {
      kit.fonts = req.body.fonts.slice(0, 12).map((f: any) => ({
        id: cleanStr(f.id, 40) || makeId("fnt"),
        role: cleanStr(f.role, 60, "Body"),
        family: cleanStr(f.family, 80, "DM Sans"),
        weight: Math.min(900, Math.max(100, Number(f.weight) || 500)),
      }));
    }
    if (Array.isArray(req.body?.logos)) {
      kit.logos = req.body.logos
        .filter((l: any) => isSafeMediaUrl(l?.url))
        .slice(0, 12)
        .map((l: any) => ({
          id: cleanStr(l.id, 40) || makeId("logo"),
          name: cleanStr(l.name, 80, "Logo"),
          url: String(l.url).trim(),
          variant: cleanStr(l.variant, 24, "primary"),
        }));
    }
    kit.updated_at = new Date().toISOString();
    db.asli_studio_brand_kit = kit;
    saveDbToFile(false);
    res.json(kit);
  });

  // Export log history
  app.post("/api/asli-studio/exports", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const entry = {
      id: makeId("exp"),
      project_id: cleanStr(req.body?.project_id, 60),
      project_name: cleanStr(req.body?.project_name, 140, "Tanpa Judul"),
      module: cleanStr(req.body?.module, 32, "graphic"),
      format: cleanStr(req.body?.format, 24, "PNG").toUpperCase(),
      detail: cleanStr(req.body?.detail, 120, ""),
      exported_by: reqUser.name || "Pengguna",
      created_at: new Date().toISOString(),
    };
    db.asli_studio_exports.unshift(entry);
    if (db.asli_studio_exports.length > 100) {
      db.asli_studio_exports = db.asli_studio_exports.slice(0, 100);
    }
    saveDbToFile(false);
    res.status(201).json(entry);
  });
}
