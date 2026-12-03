import app from './app.js';

const PORT = Number(process.env.PORT) || 5000;

app.listen(PORT, () => {
  console.log(`ZR Laundry Backend berjalan di http://localhost:${PORT}`);
});
