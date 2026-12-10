const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

/*
 * A seller's request to get the verified badge. ID photos are kept in
 * private storage (see services/privateFileService.js) and only admins can
 * view them through the API.
 */
const SellerVerification = sequelize.define("SellerVerification", {

    id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },

    userId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },

    storeId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },

    fullName: {
        type: DataTypes.STRING,
        allowNull: false
    },

    ghanaCardNumber: {
        type: DataTypes.STRING(30),
        allowNull: false
    },

    idFrontKey: {
        type: DataTypes.STRING,
        allowNull: false
    },

    idBackKey: {
        type: DataTypes.STRING,
        allowNull: false
    },

    selfieKey: {
        type: DataTypes.STRING,
        allowNull: false
    },

    businessDocKey: {
        type: DataTypes.STRING,
        allowNull: true
    },

    status: {
        type: DataTypes.ENUM("Pending", "Approved", "Rejected"),
        allowNull: false,
        defaultValue: "Pending"
    },

    rejectionReason: {
        type: DataTypes.TEXT,
        allowNull: true
    },

    reviewedBy: {
        type: DataTypes.INTEGER,
        allowNull: true
    },

    reviewedAt: {
        type: DataTypes.DATE,
        allowNull: true
    }

}, {
    timestamps: true,
    indexes: [
        { fields: ["userId"] },
        { fields: ["status"] }
    ]
});

module.exports = SellerVerification;
