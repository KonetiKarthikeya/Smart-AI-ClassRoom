const axios = require("axios");
const fs = require("fs");
const pathUtil = require("path");
const FormData = require("form-data");
const BASE = (process.env.AI_SERVICE_URL || "http://127.0.0.1:8000").replace(
  /\/$/,
  "",
);
async function post(path, body, config = {}) {
  const r = await axios.post(`${BASE}${path}`, body, {
    timeout: 10 * 60 * 1000,
    ...config,
  });
  return r.data;
}
async function del(path, config = {}) {
  const r = await axios.delete(`${BASE}${path}`, {
    timeout: 30 * 1000,
    ...config,
  });
  return r.data;
}
async function postMultipart(path, field, filePath, fields = {}, fileNames = []) {
  const form = new FormData();
  const paths = Array.isArray(filePath) ? filePath : [filePath];
  for (const [index, currentPath] of paths.entries()) {
    form.append(field, fs.createReadStream(currentPath), {
      filename: fileNames[index] || pathUtil.basename(currentPath),
    });
  }
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
  return post(path, form, {
    headers: form.getHeaders(),
    maxContentLength: Infinity,
    maxBodyLength: Infinity,
  });
}
module.exports = { post, postMultipart, del };
