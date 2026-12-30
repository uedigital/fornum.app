const url = new URLSearchParams(location.search).get("url") ?? "";
if (/^https?:\/\//.test(url)) {
  document.getElementById("retry").href = url;
  setTimeout(() => location.replace(url), 10000);
}
