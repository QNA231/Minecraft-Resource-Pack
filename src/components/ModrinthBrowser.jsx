import React, { useState, useEffect, useMemo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import {
  Search,
  Download,
  RefreshCw,
  ArrowLeft,
  ExternalLink,
  Image as ImageIcon,
  FileText,
  Layers,
  Check,
  Loader2,
  X,
  ChevronDown,
  ChevronUp,
  Heart,
  Calendar,
  Scale,
  AlertCircle,
  Sparkles,
  PackageCheck
} from 'lucide-react';

const MC_VERSIONS = [
  { id: '', label: 'Tất cả phiên bản' },
  { id: '1.21.5', label: '1.21.5' },
  { id: '1.21.4', label: '1.21.4' },
  { id: '1.21.1', label: '1.21.1' },
  { id: '1.21', label: '1.21' },
  { id: '1.20.4', label: '1.20.4' },
  { id: '1.20.1', label: '1.20.1' },
  { id: '1.19.4', label: '1.19.4' },
  { id: '1.19.2', label: '1.19.2' }
];

const CATEGORIES = [
  { id: '', label: 'Tất cả danh mục' },
  { id: '16x', label: '16x' },
  { id: '32x', label: '32x' },
  { id: '64x', label: '64x' },
  { id: '128x', label: '128x+' },
  { id: 'combat', label: 'Chiến đấu' },
  { id: 'entities', label: 'Thực thể' },
  { id: 'environment', label: 'Môi trường' },
  { id: 'gui', label: 'Giao diện' },
  { id: 'models', label: 'Mô hình 3d' },
  { id: 'realistic', label: 'Chân thực' },
  { id: 'simplistic', label: 'Đơn giản' },
  { id: 'tweaks', label: 'Tinh chỉnh' },
  { id: 'utility', label: 'Tiện ích' },
  { id: 'vanilla-like', label: 'Giữ nét gốc' }
];

const SORT_OPTIONS = [
  { id: 'relevance', label: 'Liên quan nhất' },
  { id: 'downloads', label: 'Tải nhiều nhất' },
  { id: 'follows', label: 'Theo dõi nhiều' },
  { id: 'updated', label: 'Mới cập nhật' },
  { id: 'newest', label: 'Mới phát hành' }
];

function formatNumber(n) {
  if (!n && n !== 0) return '0';
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}m`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function formatDate(isoStr) {
  if (!isoStr) return '';
  try {
    return new Date(isoStr).toLocaleDateString('vi-VN');
  } catch (e) {
    return '';
  }
}

export default function ModrinthBrowser({
  packs,
  currentFolder,
  onPackDownloaded
}) {
  const [query, setQuery] = useState('');
  const [gameVersion, setGameVersion] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('downloads');
  const [openDropdown, setOpenDropdown] = useState(null); // 'version' | 'category' | 'sort' | null

  const [results, setResults] = useState([]);
  const [totalHits, setTotalHits] = useState(0);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(null);

  // Downloading status keyed by file/version id
  const [downloadingIds, setDownloadingIds] = useState({});
  const [downloadedNames, setDownloadedNames] = useState({});

  // Project Detail Page state
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);
  const [projectDetail, setProjectDetail] = useState(null);
  const [projectVersions, setProjectVersions] = useState([]);
  const [detailTab, setDetailTab] = useState('description'); // 'description' | 'gallery' | 'versions'
  const [versionFilterMc, setVersionFilterMc] = useState('');
  const [expandedChangelogId, setExpandedChangelogId] = useState(null);
  const [lightboxImage, setLightboxImage] = useState(null);

  // Update Checker state
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updateReport, setUpdateReport] = useState(null);
  const [updatingPaths, setUpdatingPaths] = useState({});

  const localFileNamesSet = useMemo(() => {
    return new Set((packs || []).map(p => p.fileName?.toLowerCase()));
  }, [packs]);

  const runSearch = async (offset = 0, append = false) => {
    if (!window.electronAPI?.modrinthSearch) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await window.electronAPI.modrinthSearch({
        query,
        gameVersion,
        category,
        sort,
        offset,
        limit: 20
      });
      if (res?.success) {
        setResults(prev => (append ? [...prev, ...(res.hits || [])] : (res.hits || [])));
        setTotalHits(res.total_hits || 0);
      } else {
        setSearchError(res?.error || 'Không thể kết nối tới Modrinth');
      }
    } catch (e) {
      setSearchError(e.message);
    } finally {
      setSearching(false);
    }
  };

  // Initial search & re-search when filters change
  useEffect(() => {
    const timer = setTimeout(() => {
      runSearch(0, false);
    }, 220);
    return () => clearTimeout(timer);
  }, [query, gameVersion, category, sort]);

  const handleOpenProject = async (projectId) => {
    if (!window.electronAPI?.modrinthProjectDetails) return;
    setSelectedProjectId(projectId);
    setDetailTab('description');
    setVersionFilterMc(gameVersion || '');
    setExpandedChangelogId(null);
    setDetailLoading(true);
    setDetailError(null);
    setProjectDetail(null);
    setProjectVersions([]);

    try {
      const res = await window.electronAPI.modrinthProjectDetails({ projectId });
      if (res?.success) {
        setProjectDetail(res.project);
        setProjectVersions(res.versions || []);
      } else {
        setDetailError(res?.error || 'Không thể tải thông tin chi tiết');
      }
    } catch (e) {
      setDetailError(e.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDownloadVersion = async (ver, keyId) => {
    if (!currentFolder || !window.electronAPI?.modrinthDownloadPack) return;
    const primaryFile = ver?.files?.find(f => f.primary) || ver?.files?.[0];
    if (!primaryFile) return;

    setDownloadingIds(prev => ({ ...prev, [keyId]: true }));
    try {
      const res = await window.electronAPI.modrinthDownloadPack({
        url: primaryFile.url,
        filename: primaryFile.filename,
        targetDir: currentFolder,
        sha1: primaryFile.hashes?.sha1 || ''
      });
      if (res?.success) {
        setDownloadedNames(prev => ({ ...prev, [primaryFile.filename.toLowerCase()]: true }));
        if (onPackDownloaded) onPackDownloaded();
      } else {
        setSearchError(res?.error || 'Tải tệp thất bại');
      }
    } finally {
      setDownloadingIds(prev => ({ ...prev, [keyId]: false }));
    }
  };

  const handleQuickDownloadHit = async (hit) => {
    if (!currentFolder || !window.electronAPI?.modrinthProjectDetails) return;
    setDownloadingIds(prev => ({ ...prev, [hit.project_id]: true }));
    try {
      const det = await window.electronAPI.modrinthProjectDetails({ projectId: hit.project_id });
      if (!det?.success || !det.versions?.length) {
        setSearchError(det?.error || 'Không tìm thấy phiên bản tải');
        return;
      }
      const matched = det.versions.find(v => {
        if (!gameVersion) return v.version_type !== 'alpha';
        return Array.isArray(v.game_versions) && v.game_versions.includes(gameVersion);
      }) || det.versions[0];

      await handleDownloadVersion(matched, hit.project_id);
    } finally {
      setDownloadingIds(prev => ({ ...prev, [hit.project_id]: false }));
    }
  };

  const handleCheckUpdates = async () => {
    if (!window.electronAPI?.modrinthCheckUpdates || !packs?.length) return;
    setCheckingUpdates(true);
    setUpdateReport(null);
    try {
      const zipPaths = packs.filter(p => p.path?.toLowerCase().endsWith('.zip')).map(p => p.path);
      const res = await window.electronAPI.modrinthCheckUpdates({
        packPaths: zipPaths,
        gameVersion
      });
      if (res?.success) {
        setUpdateReport(res);
      } else {
        setSearchError(res?.error || 'Lỗi kiểm tra cập nhật');
      }
    } finally {
      setCheckingUpdates(false);
    }
  };

  const handleApplyUpdate = async (upd) => {
    if (!currentFolder || !window.electronAPI?.modrinthDownloadPack) return;
    setUpdatingPaths(prev => ({ ...prev, [upd.localPath]: true }));
    try {
      const res = await window.electronAPI.modrinthDownloadPack({
        url: upd.downloadUrl,
        filename: upd.filename,
        targetDir: currentFolder,
        sha1: upd.sha1,
        replaceOldPath: upd.localPath
      });
      if (res?.success) {
        setUpdateReport(prev => prev ? {
          ...prev,
          updates: prev.updates.filter(u => u.localPath !== upd.localPath)
        } : null);
        if (onPackDownloaded) onPackDownloaded();
      }
    } finally {
      setUpdatingPaths(prev => ({ ...prev, [upd.localPath]: false }));
    }
  };

  const handleOpenExternal = (url) => {
    if (url && window.electronAPI?.openExternalUrl) {
      window.electronAPI.openExternalUrl(url);
    }
  };

  // Render sanitized Markdown/HTML body safely
  const sanitizedBodyHtml = useMemo(() => {
    if (!projectDetail?.body) return '';
    try {
      const rawHtml = marked.parse(projectDetail.body, { breaks: true, gfm: true });
      return DOMPurify.sanitize(rawHtml, {
        ADD_ATTR: ['align', 'open', 'target'],
        FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed']
      });
    } catch (e) {
      return '';
    }
  }, [projectDetail?.body]);

  const handleMarkdownClick = (e) => {
    const anchor = e.target.closest('a');
    if (anchor && anchor.href) {
      e.preventDefault();
      handleOpenExternal(anchor.href);
    }
  };

  const filteredVersions = useMemo(() => {
    return projectVersions.filter(v => {
      if (!versionFilterMc) return true;
      return Array.isArray(v.game_versions) && v.game_versions.includes(versionFilterMc);
    });
  }, [projectVersions, versionFilterMc]);

  const recommendedVersion = useMemo(() => {
    if (!projectVersions.length) return null;
    if (gameVersion) {
      const match = projectVersions.find(v => v.game_versions?.includes(gameVersion) && v.version_type === 'release')
        || projectVersions.find(v => v.game_versions?.includes(gameVersion));
      if (match) return match;
    }
    return projectVersions.find(v => v.version_type === 'release') || projectVersions[0];
  }, [projectVersions, gameVersion]);

  // ==========================================
  // VIEW 2: WEB-STYLE PROJECT DETAIL PAGE
  // ==========================================
  if (selectedProjectId) {
    return (
      <div className="flex flex-col h-full bg-[var(--bg-app)] select-none overflow-hidden">
        {/* Top breadcrumb */}
        <div className="h-10 px-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between shrink-0">
          <button
            onClick={() => setSelectedProjectId(null)}
            className="flex items-center space-x-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Quay lại danh sách Modrinth</span>
          </button>

          {projectDetail && (
            <button
              onClick={() => handleOpenExternal(`https://modrinth.com/resourcepack/${projectDetail.slug || projectDetail.id}`)}
              className="flex items-center space-x-1 text-[11px] text-emerald-400 hover:text-emerald-300 transition cursor-pointer"
            >
              <span>Mở trên web Modrinth</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Lightbox modal for gallery screenshots */}
        {lightboxImage && (
          <div
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-6"
          >
            <div className="max-w-4xl max-h-full flex flex-col items-center space-y-2" onClick={(e) => e.stopPropagation()}>
              <img src={lightboxImage.url} alt="" className="max-h-[80vh] rounded-xl border border-[#373b47] shadow-2xl object-contain" />
              {lightboxImage.title && <div className="text-xs font-semibold text-gray-100">{lightboxImage.title}</div>}
              {lightboxImage.description && <div className="text-[11px] text-gray-400">{lightboxImage.description}</div>}
              <button
                onClick={() => setLightboxImage(null)}
                className="px-3 py-1 rounded bg-[#252834] text-xs text-gray-200 hover:bg-[#323646] cursor-pointer"
              >
                Đóng ảnh
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {detailLoading ? (
            <div className="flex flex-col items-center justify-center py-20 text-xs text-[var(--text-secondary)] space-y-2">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
              <span>Đang tải trang chi tiết từ Modrinth...</span>
            </div>
          ) : detailError ? (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{detailError}</span>
            </div>
          ) : projectDetail && (
            <>
              {/* Header Banner */}
              <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-3">
                <div className="flex items-start gap-3.5">
                  <div className="w-16 h-16 rounded-xl bg-[var(--bg-app)] border border-[var(--border-strong)] overflow-hidden shrink-0 flex items-center justify-center">
                    {projectDetail.icon_url ? (
                      <img src={projectDetail.icon_url} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <Layers className="w-7 h-7 text-[var(--text-muted)]" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="min-w-0">
                        <h2 className="text-base font-bold text-[var(--text-primary)] leading-snug">
                          {projectDetail.title}
                        </h2>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                          {projectDetail.description}
                        </p>
                      </div>

                      {recommendedVersion && (
                        <button
                          onClick={() => handleDownloadVersion(recommendedVersion, recommendedVersion.id)}
                          disabled={downloadingIds[recommendedVersion.id] || !currentFolder}
                          className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm transition disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          {downloadingIds[recommendedVersion.id] ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>Tải bản {recommendedVersion.version_number}</span>
                        </button>
                      )}
                    </div>

                    {/* Metadata badges */}
                    <div className="flex items-center flex-wrap gap-2 mt-2.5 text-[11px] text-[var(--text-secondary)]">
                      <span className="flex items-center space-x-1">
                        <Download className="w-3 h-3 text-emerald-400" />
                        <strong className="text-[var(--text-primary)]">{formatNumber(projectDetail.downloads)}</strong>
                      </span>
                      <span className="flex items-center space-x-1">
                        <Heart className="w-3 h-3 text-rose-400" />
                        <strong className="text-[var(--text-primary)]">{formatNumber(projectDetail.followers)}</strong>
                      </span>
                      {projectDetail.updated && (
                        <span className="flex items-center space-x-1">
                          <Calendar className="w-3 h-3 text-blue-400" />
                          <span>Cập nhật: {formatDate(projectDetail.updated)}</span>
                        </span>
                      )}
                      {projectDetail.license?.id && (
                        <span className="flex items-center space-x-1">
                          <Scale className="w-3 h-3 text-amber-400" />
                          <span>{projectDetail.license.id}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Categories + External links */}
                <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center flex-wrap gap-1">
                    {(projectDetail.categories || []).map(cat => (
                      <span key={cat} className="px-2 py-0.5 rounded bg-[var(--bg-muted)] text-[10px] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                        {cat}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center space-x-2 text-[11px]">
                    {projectDetail.source_url && (
                      <button onClick={() => handleOpenExternal(projectDetail.source_url)} className="text-[var(--text-secondary)] hover:text-emerald-400 cursor-pointer">
                        Mã nguồn
                      </button>
                    )}
                    {projectDetail.issues_url && (
                      <button onClick={() => handleOpenExternal(projectDetail.issues_url)} className="text-[var(--text-secondary)] hover:text-emerald-400 cursor-pointer">
                        Báo lỗi
                      </button>
                    )}
                    {projectDetail.wiki_url && (
                      <button onClick={() => handleOpenExternal(projectDetail.wiki_url)} className="text-[var(--text-secondary)] hover:text-emerald-400 cursor-pointer">
                        Wiki
                      </button>
                    )}
                    {projectDetail.discord_url && (
                      <button onClick={() => handleOpenExternal(projectDetail.discord_url)} className="text-[var(--text-secondary)] hover:text-emerald-400 cursor-pointer">
                        Discord
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Detail Sub-tabs */}
              <div className="flex items-center space-x-1 border-b border-[var(--border-subtle)] pb-2">
                <button
                  onClick={() => setDetailTab('description')}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                    detailTab === 'description'
                      ? 'bg-[var(--bg-elevated)] text-emerald-400 border border-[var(--border-strong)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Mô tả chi tiết</span>
                </button>

                <button
                  onClick={() => setDetailTab('gallery')}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                    detailTab === 'gallery'
                      ? 'bg-[var(--bg-elevated)] text-emerald-400 border border-[var(--border-strong)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Thư viện ảnh ({projectDetail.gallery?.length || 0})</span>
                </button>

                <button
                  onClick={() => setDetailTab('versions')}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                    detailTab === 'versions'
                      ? 'bg-[var(--bg-elevated)] text-emerald-400 border border-[var(--border-strong)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Phiên bản ({projectVersions.length})</span>
                </button>
              </div>

              {/* TAB 1: Rich Markdown/HTML Description */}
              {detailTab === 'description' && (
                <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] select-text">
                  {sanitizedBodyHtml ? (
                    <div
                      className="modrinth-markdown"
                      onClick={handleMarkdownClick}
                      dangerouslySetInnerHTML={{ __html: sanitizedBodyHtml }}
                    />
                  ) : (
                    <div className="text-xs text-[var(--text-muted)] italic">
                      Tác giả chưa cung cấp mô tả chi tiết cho dự án này.
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: Gallery */}
              {detailTab === 'gallery' && (
                <div>
                  {!projectDetail.gallery?.length ? (
                    <div className="text-center py-12 text-xs text-[var(--text-muted)]">
                      Dự án này chưa có ảnh minh họa trong thư viện.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {projectDetail.gallery.map((img, idx) => (
                        <div
                          key={img.url || idx}
                          onClick={() => setLightboxImage(img)}
                          className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] overflow-hidden cursor-pointer hover:border-emerald-500/50 transition group"
                        >
                          <div className="aspect-video bg-[var(--bg-app)] overflow-hidden">
                            <img src={img.url} alt={img.title || ''} className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform" />
                          </div>
                          {(img.title || img.description) && (
                            <div className="p-2.5 space-y-0.5">
                              {img.title && <div className="text-xs font-semibold text-[var(--text-primary)] truncate">{img.title}</div>}
                              {img.description && <div className="text-[11px] text-[var(--text-secondary)] line-clamp-2">{img.description}</div>}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: Versions list */}
              {detailTab === 'versions' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-xs text-[var(--text-secondary)]">
                      Hiển thị {filteredVersions.length} bản phát hành
                    </span>
                    <div className="flex items-center space-x-1 flex-wrap gap-1">
                      <button
                        onClick={() => setVersionFilterMc('')}
                        className={`px-2 py-0.5 rounded text-[11px] border cursor-pointer ${
                          !versionFilterMc
                            ? 'bg-emerald-600 text-white border-emerald-500'
                            : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                        }`}
                      >
                        Tất cả
                      </button>
                      {(projectDetail.game_versions || []).slice(-6).reverse().map(gv => (
                        <button
                          key={gv}
                          onClick={() => setVersionFilterMc(gv)}
                          className={`px-2 py-0.5 rounded text-[11px] border cursor-pointer ${
                            versionFilterMc === gv
                              ? 'bg-emerald-600 text-white border-emerald-500'
                              : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                          }`}
                        >
                          {gv}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    {filteredVersions.map(ver => {
                      const primaryFile = ver.files?.find(f => f.primary) || ver.files?.[0];
                      const isDownloading = Boolean(downloadingIds[ver.id]);
                      const isLocal = primaryFile && (localFileNamesSet.has(primaryFile.filename.toLowerCase()) || downloadedNames[primaryFile.filename.toLowerCase()]);
                      const isOpenLog = expandedChangelogId === ver.id;

                      return (
                        <div key={ver.id} className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center space-x-2 flex-wrap">
                                <span className="text-xs font-bold text-[var(--text-primary)]">{ver.name || ver.version_number}</span>
                                <span className={`px-1.5 py-0.2 rounded text-[10px] font-semibold border ${
                                  ver.version_type === 'release'
                                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                    : ver.version_type === 'beta'
                                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                    : 'bg-red-500/15 text-red-400 border-red-500/30'
                                }`}>
                                  {ver.version_type}
                                </span>
                                <span className="text-[10px] text-[var(--text-muted)] font-mono">
                                  {formatDate(ver.date_published)}
                                </span>
                                {primaryFile?.size && (
                                  <span className="text-[10px] text-[var(--text-muted)] font-mono">
                                    {(primaryFile.size / (1024 * 1024)).toFixed(2)} mb
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center flex-wrap gap-1">
                                {(ver.game_versions || []).slice(0, 6).map(gv => (
                                  <span key={gv} className="px-1.5 py-0.2 rounded bg-[var(--bg-app)] text-[10px] font-mono text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                                    {gv}
                                  </span>
                                ))}
                                {(ver.game_versions?.length || 0) > 6 && (
                                  <span className="text-[10px] text-[var(--text-muted)]">+{ver.game_versions.length - 6}</span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center space-x-1.5 shrink-0">
                              {ver.changelog && (
                                <button
                                  onClick={() => setExpandedChangelogId(isOpenLog ? null : ver.id)}
                                  className="px-2 py-1 rounded bg-[var(--bg-muted)] hover:bg-[var(--bg-hover)] text-[11px] text-[var(--text-secondary)] cursor-pointer"
                                >
                                  {isOpenLog ? 'Ẩn thay đổi' : 'Thay đổi'}
                                </button>
                              )}

                              {primaryFile && (
                                <button
                                  onClick={() => handleDownloadVersion(ver, ver.id)}
                                  disabled={isDownloading || !currentFolder}
                                  className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                                    isLocal
                                      ? 'bg-[var(--bg-muted)] text-emerald-400 border border-emerald-500/30'
                                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                  }`}
                                >
                                  {isDownloading ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : isLocal ? (
                                    <Check className="w-3.5 h-3.5" />
                                  ) : (
                                    <Download className="w-3.5 h-3.5" />
                                  )}
                                  <span>{isLocal ? 'Tải lại' : 'Tải bản này'}</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {isOpenLog && ver.changelog && (
                            <div className="p-2.5 rounded-lg bg-[var(--bg-app)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] whitespace-pre-wrap font-mono max-h-40 overflow-y-auto select-text">
                              {ver.changelog}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  // ==========================================
  // VIEW 1: SEARCH, FILTERS & UPDATE CHECKER
  // ==========================================
  const activeVersionLabel = MC_VERSIONS.find(v => v.id === gameVersion)?.label || 'Tất cả phiên bản';
  const activeCategoryLabel = CATEGORIES.find(c => c.id === category)?.label || 'Tất cả danh mục';
  const activeSortLabel = SORT_OPTIONS.find(s => s.id === sort)?.label || 'Sắp xếp';

  return (
    <div className="flex flex-col h-full bg-[var(--bg-app)] select-none overflow-hidden">
      {/* Search & Filter Header */}
      <div className="p-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center space-x-2">
            <span className="font-bold text-[var(--text-primary)] text-xs tracking-wide">
              Kho tải Modrinth
            </span>
            {totalHits > 0 && (
              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                {totalHits.toLocaleString()} kết quả
              </span>
            )}
          </div>

          <button
            onClick={handleCheckUpdates}
            disabled={checkingUpdates || !packs?.length}
            className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-strong)] text-[11px] font-medium text-blue-400 transition cursor-pointer disabled:opacity-50"
            title="Quét mã sha1 các pack .zip hiện có để kiểm tra bản cập nhật mới trên Modrinth"
          >
            {checkingUpdates ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Sparkles className="w-3 h-3" />
            )}
            <span>Kiểm tra cập nhật ({packs?.length || 0})</span>
          </button>
        </div>

        {/* Search input + 3 Custom Dropdowns */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Tìm trên Modrinth..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full pl-8 pr-7 py-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-emerald-500/60"
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                className="absolute right-2 top-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 cursor-pointer"
                title="Xóa từ khóa"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* MC Version Custom Dropdown */}
          <div className="relative">
            <button
              onClick={() => setOpenDropdown(openDropdown === 'version' ? null : 'version')}
              className="px-2.5 py-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-primary)] flex items-center space-x-1.5 hover:border-[var(--border-strong)] cursor-pointer"
            >
              <span>{activeVersionLabel}</span>
              <ChevronDown className="w-3 h-3 text-[var(--text-muted)]" />
            </button>
            {openDropdown === 'version' && (
              <div className="absolute right-0 mt-1 w-40 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-xl z-30 py-1 max-h-56 overflow-y-auto">
                {MC_VERSIONS.map(v => (
                  <button
                    key={v.id}
                    onClick={() => {
                      setGameVersion(v.id);
                      setOpenDropdown(null);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-[11px] transition cursor-pointer ${
                      gameVersion === v.id ? 'bg-emerald-600/20 text-emerald-400' : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Category Custom Dropdown */}
          <div className="relative">
            <button
              onClick={() => setOpenDropdown(openDropdown === 'category' ? null : 'category')}
              className="px-2.5 py-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-primary)] flex items-center space-x-1.5 hover:border-[var(--border-strong)] cursor-pointer"
            >
              <span>{activeCategoryLabel}</span>
              <ChevronDown className="w-3 h-3 text-[var(--text-muted)]" />
            </button>
            {openDropdown === 'category' && (
              <div className="absolute right-0 mt-1 w-44 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-xl z-30 py-1 max-h-60 overflow-y-auto">
                {CATEGORIES.map(c => (
                  <button
                    key={c.id}
                    onClick={() => {
                      setCategory(c.id);
                      setOpenDropdown(null);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-[11px] transition cursor-pointer ${
                      category === c.id ? 'bg-emerald-600/20 text-emerald-400' : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Sort Custom Dropdown */}
          <div className="relative">
            <button
              onClick={() => setOpenDropdown(openDropdown === 'sort' ? null : 'sort')}
              className="px-2.5 py-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-primary)] flex items-center space-x-1.5 hover:border-[var(--border-strong)] cursor-pointer"
            >
              <span>{activeSortLabel}</span>
              <ChevronDown className="w-3 h-3 text-[var(--text-muted)]" />
            </button>
            {openDropdown === 'sort' && (
              <div className="absolute right-0 mt-1 w-40 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-xl z-30 py-1">
                {SORT_OPTIONS.map(s => (
                  <button
                    key={s.id}
                    onClick={() => {
                      setSort(s.id);
                      setOpenDropdown(null);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-[11px] transition cursor-pointer ${
                      sort === s.id ? 'bg-emerald-600/20 text-emerald-400' : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {searchError && (
          <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center justify-between">
            <span>{searchError}</span>
            <button onClick={() => setSearchError(null)} className="text-red-300 hover:text-white cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Update Checker Results Banner */}
        {updateReport && (
          <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-blue-500/30 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2 text-xs font-semibold text-blue-300">
                <PackageCheck className="w-4 h-4 text-blue-400" />
                <span>
                  Đã đối chiếu {updateReport.matchedCount} pack từ Modrinth — {updateReport.updates.length} bản cập nhật mới
                </span>
              </div>
              <button
                onClick={() => setUpdateReport(null)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {updateReport.updates.length === 0 ? (
              <div className="text-[11px] text-emerald-400">
                Toàn bộ các pack nhận diện từ Modrinth đều đang ở phiên bản mới nhất.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {updateReport.updates.map(upd => (
                  <div key={upd.localPath} className="p-2 rounded-lg bg-[var(--bg-app)] border border-[var(--border-subtle)] flex items-center justify-between gap-2">
                    <div className="flex items-center space-x-2 min-w-0">
                      {upd.iconUrl && <img src={upd.iconUrl} alt="" className="w-7 h-7 rounded shrink-0" />}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">{upd.projectTitle}</div>
                        <div className="text-[10px] font-mono text-[var(--text-secondary)] truncate">
                          {upd.currentVersionNumber} → <span className="text-emerald-400 font-semibold">{upd.latestVersionNumber}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => handleApplyUpdate(upd)}
                      disabled={updatingPaths[upd.localPath]}
                      className="flex items-center space-x-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold transition shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {updatingPaths[upd.localPath] ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3" />
                      )}
                      <span>Cập nhật</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Search Results */}
        {searching && results.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-xs text-[var(--text-secondary)] space-y-2">
            <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
            <span>Đang tìm kiếm trên Modrinth...</span>
          </div>
        ) : results.length === 0 ? (
          <div className="text-center py-16 text-xs text-[var(--text-muted)]">
            Không tìm thấy resource pack phù hợp trên Modrinth.
          </div>
        ) : (
          <>
            <div className="space-y-2">
              {results.map(hit => {
                const isDownloading = Boolean(downloadingIds[hit.project_id]);
                const alreadyInstalled = localFileNamesSet.has((hit.slug + '.zip').toLowerCase());

                return (
                  <div
                    key={hit.project_id}
                    className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition flex items-start gap-3"
                  >
                    <div
                      onClick={() => handleOpenProject(hit.project_id)}
                      className="w-12 h-12 rounded-lg bg-[var(--bg-app)] border border-[var(--border-subtle)] overflow-hidden shrink-0 cursor-pointer flex items-center justify-center"
                    >
                      {hit.icon_url ? (
                        <img src={hit.icon_url} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <Layers className="w-5 h-5 text-[var(--text-muted)]" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          onClick={() => handleOpenProject(hit.project_id)}
                          className="text-xs font-bold text-[var(--text-primary)] hover:text-emerald-400 transition truncate text-left cursor-pointer"
                        >
                          {hit.title}
                        </button>
                        <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                          bởi {hit.author}
                        </span>
                      </div>

                      <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                        {hit.description}
                      </p>

                      <div className="flex items-center justify-between flex-wrap gap-2 pt-0.5">
                        <div className="flex items-center space-x-2.5 text-[10px] text-[var(--text-muted)]">
                          <span className="flex items-center space-x-1">
                            <Download className="w-3 h-3 text-emerald-400" />
                            <span>{formatNumber(hit.downloads)}</span>
                          </span>
                          <span className="flex items-center space-x-1">
                            <Heart className="w-3 h-3 text-rose-400" />
                            <span>{formatNumber(hit.follows)}</span>
                          </span>
                          {hit.display_categories?.slice(0, 3).map(c => (
                            <span key={c} className="px-1.5 py-0.2 rounded bg-[var(--bg-app)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                              {c}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => handleQuickDownloadHit(hit)}
                      disabled={isDownloading || !currentFolder}
                      className={`flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition shrink-0 cursor-pointer disabled:opacity-50 ${
                        alreadyInstalled
                          ? 'bg-[var(--bg-muted)] text-emerald-400 border border-emerald-500/30'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      }`}
                      title="Tải trực tiếp phiên bản mới nhất vào thư mục resourcepacks"
                    >
                      {isDownloading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>Tải về</span>
                    </button>
                  </div>
                );
              })}
            </div>

            {results.length < totalHits && (
              <div className="text-center pt-2">
                <button
                  onClick={() => runSearch(results.length, true)}
                  disabled={searching}
                  className="px-4 py-1.5 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] font-medium transition cursor-pointer disabled:opacity-50"
                >
                  {searching ? 'Đang tải...' : `Xem thêm (${(totalHits - results.length).toLocaleString()} kết quả)`}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
