const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

/* =========================================================
   PENDING REGISTRATIONS
   A sign-up waits here until the 6-digit code emailed to the
   person is confirmed. Only then is the real account created.
   sequelize.sync() creates this table on start.
========================================================= */

const PendingRegistration = sequelize.define(
    "PendingRegistration",
    {
        id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
        email: { type: DataTypes.STRING, allowNull: false, unique: true },
        /* sign-up form values (password already hashed) */
        data: { type: DataTypes.TEXT, allowNull: false },
        codeHash: { type: DataTypes.STRING(100), allowNull: false },
        expiresAt: { type: DataTypes.DATE, allowNull: false },
        attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        sends: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
        lastSentAt: { type: DataTypes.DATE, allowNull: true },
        ipAddress: { type: DataTypes.STRING(64), allowNull: true }
    },
    { timestamps: true }
);

module.exports = PendingRegistration;
