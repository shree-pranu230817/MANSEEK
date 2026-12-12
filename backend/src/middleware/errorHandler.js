const errorHandler = (err, req, res, next) => {
  const detail = err?.stack || err?.error?.description || err?.message || String(err);
  console.error('[API Error]', detail);

  if (err.name === 'MulterError') {
    const errorMsg = err.code === 'LIMIT_FILE_SIZE'
      ? 'Image size exceeds the 5MB limit. Please upload a smaller image!'
      : `File upload error: ${err.message}`;
    return res.status(400).json({ error: errorMsg });
  }

  const statusCode = Number.isInteger(err?.statusCode) && err.statusCode >= 400 && err.statusCode < 600
    ? err.statusCode
    : 500;

  res.status(statusCode).json({
    error: statusCode < 500
      ? (err?.error?.description || err?.message || 'Request failed')
      : 'Internal Server Error',
    message: process.env.NODE_ENV === 'development'
      ? (err?.error?.description || err?.message || 'Something went wrong')
      : 'Something went wrong'
  });
};

module.exports = errorHandler;
