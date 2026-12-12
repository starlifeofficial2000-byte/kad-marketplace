const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

/* =========================================================
   BLOCKED IP ADDRESSES
   Requests from these addresses get 403 from the API.
   sequelize.sync() creates this table on start.
========================================================= */

const BlockedIp = sequelize.define(
    "BlockedIp",
    {
        id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
        ipAddress: { type: DataTypes.STRING(64), allowNull: false, unique: true },
        reason: { type: DataTypes.STRING(255), allowNull: true },
        blockedBy: { type: DataTypes.INTEGER, allowNull: true },
        hits: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        lastHitAt: { type: DataTypes.DATE, allowNull: true }
    },
    { timestamps: true }
);

module.exports = BlockedIp;
