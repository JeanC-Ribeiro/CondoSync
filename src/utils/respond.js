export function sendData(res, data, status = 200) {
  res.status(status).json({ data });
}

export function sendList(res, { rows, total, page, pageSize }) {
  res.json({
    data: rows,
    meta: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  });
}

export function sendNoContent(res) {
  res.status(204).end();
}
