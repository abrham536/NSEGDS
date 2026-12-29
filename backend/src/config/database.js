const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');

let memoryReplSet = null;

const connectDB = async () => {
  const uri = process.env.MONGODB_URI;

  try {
    if (uri && process.env.NODE_ENV !== 'test') {
      console.log(`Connecting to MongoDB at: ${uri.replace(/\/\/.*@/, '//<credentials>@')}`);
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 5000
      });
      console.log('MongoDB connected successfully.');
      return;
    }
  } catch (err) {
    console.warn('Could not connect to external MongoDB URI:', err.message);
    if (process.env.NODE_ENV === 'production') {
      throw err;
    }
    console.log('Falling back to local MongoMemoryReplSet for development with transaction support...');
  }

  // Fallback to local persistent MongoDB replica set for transactions.
  // In development, persist data to disk so created users/records survive restarts.
  try {
    const { MongoMemoryReplSet, MongoMemoryServer } = require('mongodb-memory-server');
    const isTest = process.env.NODE_ENV === 'test';
    const localPort = Number(process.env.LOCAL_MONGO_PORT || 55516);
    const localReplSetName = process.env.LOCAL_MONGO_REPLSET || 'testset';

    if (isTest) {
      memoryReplSet = await MongoMemoryReplSet.create({
        replSet: { count: 1, storageEngine: 'wiredTiger', dbName: 'essential_goods' }
      });
      const replSetUri = memoryReplSet.getUri();
      await mongoose.connect(replSetUri);
      console.log('Local MongoDB Replica Set connected at:', replSetUri);
      return;
    }

    const dbPath = path.resolve(__dirname, '../../.local-mongo-data');
    fs.mkdirSync(dbPath, { recursive: true });
    console.log('Using persistent local MongoDB data folder:', dbPath);

    const isInitialized = fs.existsSync(path.join(dbPath, 'WiredTiger'));
    if (isInitialized) {
      // Reuse existing replica set without calling replSetInitiate again
      memoryReplSet = await MongoMemoryServer.create({
        instance: {
          port: localPort,
          ip: '127.0.0.1',
          dbPath,
          dbName: 'essential_goods',
          storageEngine: 'wiredTiger',
          args: ['--replSet', localReplSetName]
        }
      });
      const existingUri = `mongodb://127.0.0.1:${localPort}/essential_goods?replicaSet=${localReplSetName}`;
      await mongoose.connect(existingUri, { serverSelectionTimeoutMS: 15000 });
      console.log('Persistent local MongoDB Replica Set connected at:', existingUri);
    } else {
      memoryReplSet = await MongoMemoryReplSet.create({
        replSet: {
          name: localReplSetName,
          count: 1,
          storageEngine: 'wiredTiger',
          dbName: 'essential_goods'
        },
        instanceOpts: [{ port: localPort, ip: '127.0.0.1', dbPath, storageEngine: 'wiredTiger' }]
      });
      const replSetUri = memoryReplSet.getUri();
      await mongoose.connect(replSetUri);
      console.log('Local MongoDB Replica Set connected at:', replSetUri);
    }
  } catch (memErr) {
    console.error('Failed to initialize MongoDB connection:', memErr.message);
    throw memErr;
  }
};

const disconnectDB = async () => {
  try {
    await mongoose.disconnect();
    if (memoryReplSet) {
      await memoryReplSet.stop({ doCleanup: process.env.NODE_ENV === 'test' });
    }
  } catch (err) {
    console.error('Error during MongoDB disconnect:', err.message);
  }
};

module.exports = {
  connectDB,
  disconnectDB
};
