/* 地图路书系列 — 本地 Leaflet，地图不可用时回退到路书卡片 */
(function () {
  "use strict";

  const frame = document.querySelector(".map-frame");
  const status = document.getElementById("mapStatus");
  const SITE_ROOT = new URL("../", document.baseURI);
  const sites = [
    { name: "清明上河图 · 汴京一日", coords: [34.797, 114.348], href: new URL("qingming/", SITE_ROOT).href, kicker: "北宋 · 汴京" },
    { name: "新场古镇的千年慢行", coords: [31.053, 121.649], href: new URL("xinchang/", SITE_ROOT).href, kicker: "上海 · 新场" },
    { name: "一日迪士尼", coords: [31.144, 121.657], href: new URL("disney/", SITE_ROOT).href, kicker: "上海 · 迪士尼" },
    { name: "湖城临港", coords: [30.90, 121.92], href: new URL("lingang/", SITE_ROOT).href, kicker: "上海 · 临港" },
    { name: "小陆家嘴天际线", coords: [31.236, 121.502], href: new URL("lujiazui/", SITE_ROOT).href, kicker: "上海 · 浦东" },
    { name: "世博 · 前滩", coords: [31.18, 121.48], href: new URL("shibo-qiantan/", SITE_ROOT).href, kicker: "上海 · 世博前滩" },
    { name: "衡复 · 新天地", coords: [31.21, 121.44], href: new URL("hengfu-xintiandi/", SITE_ROOT).href, kicker: "上海 · 衡复新天地" },
    { name: "龙华 · 西岸", coords: [31.17, 121.46], href: new URL("longhua-westbund/", SITE_ROOT).href, kicker: "上海 · 龙华西岸" },
  ];

  function showFallback(message) {
    frame.classList.remove("map-ready");
    frame.querySelector(".map-fallback")?.removeAttribute("aria-hidden");
    if (status) status.textContent = message;
  }

  if (!window.L) {
    showFallback("地图脚本加载失败。请使用下方路书卡片。");
    return;
  }

  const map = L.map("map", {
    scrollWheelZoom: false,
    attributionControl: true,
    minZoom: 6,
    maxZoom: 9,
  });
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution('© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" aria-label="OpenStreetMap 版权说明（新窗口）">OpenStreetMap</a>');

  let settled = false;
  const resourceTimeout = window.setTimeout(() => {
    if (!settled) showFallback("地图资源加载超时。请使用下方路书卡片。");
  }, 8000);

  const mapBounds = L.latLngBounds([29.5352, 112.5], [36.5979, 123.75]);
  const baseImage = new Image();
  baseImage.onload = () => {
    if (!baseImage.naturalWidth) {
      baseImage.onerror();
      return;
    }
    L.imageOverlay(baseImage.src, mapBounds, { interactive: false }).addTo(map);
    settled = true;
    window.clearTimeout(resourceTimeout);
    frame.classList.add("map-ready");
    frame.querySelector(".map-fallback")?.setAttribute("aria-hidden", "true");
    if (status) status.textContent = "地图已加载；也可使用下方路书卡片。";
  };
  baseImage.onerror = () => {
    // 按 IMAGE-POLICY：失败时不再自动拉取 3.6 MB PNG，直接降级到卡片。
    window.clearTimeout(resourceTimeout);
    showFallback("地图图片加载失败。请使用下方路书卡片。如需高清原图，可在下方链接手动下载。");
  };
  baseImage.src = "./vendor/map-base.webp";
  map.setMaxBounds(mapBounds.pad(0.05));
  // Leaflet owns the generated zoom anchors: give them stable accessible names.
  map.getContainer().setAttribute("aria-label", "路书分布地图，可用方向键平移，加减键缩放");
  map.on("zoomleveladd", () => {
    map.getContainer().querySelectorAll(".leaflet-control-zoom a").forEach((link, index) => {
      link.setAttribute("aria-label", index ? "放大地图" : "缩小地图");
    });
  });
  map.getContainer().addEventListener("keydown", event => {
    if (event.target !== map.getContainer()) return;
    if (event.key === "+" || event.key === "=") { event.preventDefault(); map.zoomIn(); }
    else if (event.key === "-" || event.key === "_") { event.preventDefault(); map.zoomOut(); }
    else if (event.key.startsWith("Arrow")) {
      event.preventDefault();
      map.panBy({ x: event.key === "ArrowRight" ? -80 : event.key === "ArrowLeft" ? 80 : 0, y: event.key === "ArrowDown" ? -80 : event.key === "ArrowUp" ? 80 : 0 }, { animate: true });
    }
  });

  const markerEntries = [];
  const candidateOffsets = [[0, 0]];
  for (const radius of [56, 112, 168, 224]) {
    for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI * 2 / 16;
      candidateOffsets.push([Math.round(Math.cos(angle) * radius), Math.round(Math.sin(angle) * radius)]);
    }
  }

  function markerIcon(index, offset) {
    return L.divIcon({
      className: "roadbook-marker",
      html: `<span class="map-marker" aria-hidden="true">${index + 1}</span>`,
      iconSize: [44, 44],
      iconAnchor: [22 - offset[0], 22 - offset[1]],
    });
  }

  sites.forEach((site, index) => {
    const popupHtml = `<a href="${site.href}"><strong>${site.name}</strong></a><br><small>${site.kicker}</small>`;
    const marker = L.marker(site.coords, {
      icon: markerIcon(index, [0, 0]),
      title: site.name,
      alt: `${index + 1}. ${site.name}`,
      keyboard: true,
    }).addTo(map).bindPopup(popupHtml);
    const markerElement = marker.getElement();
    if (markerElement) {
      markerElement.setAttribute("role", "button");
      markerElement.setAttribute("aria-label", `${index + 1}. ${site.name}，按回车查看路书`);
      markerElement.setAttribute("tabindex", "0");
    }

    const leader = L.polyline([site.coords, site.coords], {
      color: "#b04a2f",
      weight: 1.5,
      dashArray: "4 4",
      interactive: false,
      pane: "overlayPane",
    }).addTo(map);

    marker.on("popupopen", () => {
      markerEntries.forEach((entry) => entry.marker.getElement()?.classList.remove("active"));
      marker.getElement()?.classList.add("active");
    });
    marker.on("popupclose", () => marker.getElement()?.classList.remove("active"));
    marker.on("popupopen", () => {
      const title = marker.getElement()?.querySelector(".map-marker");
      if (title) title.setAttribute("aria-label", `${index + 1}. ${site.name}，已选中`);
    });

    markerEntries.push({ marker, leader, coords: site.coords, index });
  });

  function layoutMarkers() {
    const size = map.getSize();
    const placed = [];
    const minCenter = 28;
    const maxX = Math.max(minCenter, size.x - minCenter);
    const maxY = Math.max(minCenter, size.y - minCenter);

    markerEntries.forEach((entry) => {
      const base = map.latLngToContainerPoint(entry.coords);
      let chosen = candidateOffsets[0];

      for (const offset of candidateOffsets) {
        const center = base.add(L.point(offset));
        const inBounds = center.x >= minCenter && center.x <= maxX && center.y >= minCenter && center.y <= maxY;
        const overlaps = placed.some((other) => Math.abs(center.x - other.x) < 52 && Math.abs(center.y - other.y) < 52);
        if (inBounds && !overlaps) {
          chosen = offset;
          break;
        }
      }

      entry.marker.setIcon(markerIcon(entry.index, chosen));
      const center = base.add(L.point(chosen));
      placed.push(center);
      entry.leader.setLatLngs([entry.coords, map.containerPointToLatLng(center)]);
    });
  }

  const group = L.featureGroup(markerEntries.map((entry) => entry.marker));
  map.fitBounds(group.getBounds().pad(0.15));
  map.whenReady(layoutMarkers);
  map.on("moveend zoomend resize", layoutMarkers);
})();
