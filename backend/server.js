const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const { seedIfEmpty } = require('./utils/seed');
const { app } = require('./app');

// Initialize & seed SQLite database automatically on first run
seedIfEmpty();

const PORT = process.env.PORT || 5000;

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`HomeCare Full-Stack Server running at http://localhost:${PORT}`);
  });
}

module.exports = { app };
