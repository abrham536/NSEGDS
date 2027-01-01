require('dotenv').config();
const cron = require('node-cron');
const app = require('./app');
const { connectDB } = require('./config/database');
const { runAlertScans } = require('./jobs/alertJob');
const User = require('./models/User');
const seedData = require('./config/seed');
const inventoryService = require('./services/inventoryService');

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();

    // Auto-seed only outside production when database is empty
    const userCount = await User.countDocuments();
    if (userCount === 0 && process.env.NODE_ENV !== 'production') {
      console.log('No existing users detected. Auto-populating initial administrative seeds...');
      await seedData({ shouldConnect: false, shouldDisconnect: false });
    } else if (userCount === 0) {
      console.warn('No users found in production mode. Skipping automatic demo seed.');
    }

    // Backfill originalQuantity for pre-existing Inventory batches from their first StockMovement
    await inventoryService.backfillMissingOriginalQuantities();

    // Schedule daily alert scan job (00:00 daily per UC-09) and run once on startup
    cron.schedule('0 0 * * *', () => {
      runAlertScans().catch(err => console.error('Daily alert job error:', err));
    });
    runAlertScans().catch(err => console.error('Startup alert scan error:', err));

    app.listen(PORT, () => {
      console.log(`Server is running on port ${PORT} in ${process.env.NODE_ENV || 'development'} mode.`);
      console.log(`Health check: http://localhost:${PORT}/api/v1/health`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
};

startServer();
