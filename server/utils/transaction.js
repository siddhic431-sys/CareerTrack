const mongoose = require("mongoose");

/**
 * Runs work inside a MongoDB ACID transaction and always closes the session.
 * Supported on MongoDB Atlas replica sets (and local replica sets).
 */
const withTransaction = async (work) => {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};

module.exports = {
  withTransaction,
};
