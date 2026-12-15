const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

/*
 * sequelize.sync() creates missing tables but never adds new columns to
 * tables that already exist. This adds any listed column that is missing,
 * so new features work on the live database without a manual migration.
 */
const COLUMNS = {
    Reports: {
        adminNote: { type: DataTypes.TEXT, allowNull: true },
        actionTaken: { type: DataTypes.STRING(40), allowNull: true },
        resolvedBy: { type: DataTypes.INTEGER, allowNull: true },
        resolvedAt: { type: DataTypes.DATE, allowNull: true }
    },
    /* account security (email verification, sign-out everywhere, admin codes) */
    Users: {
        emailVerifyToken: { type: DataTypes.STRING(128), allowNull: true },
        emailVerifyExpires: { type: DataTypes.DATE, allowNull: true },
        registrationIp: { type: DataTypes.STRING(64), allowNull: true },
        phoneKey: { type: DataTypes.STRING(20), allowNull: true },
        tokenVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        otpAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        adminAccessCode: { type: DataTypes.STRING(100), allowNull: true },
        totpSecret: { type: DataTypes.STRING(255), allowNull: true },
        totpEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
        totpLastStep: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }
    }
};

/*
 * Existing columns that must now accept NULL.
 * AuditLogs.adminId: visitor location logs and logs kept after an
 * attacker's account is deleted have no admin.
 */
const NULLABLE = {
    AuditLogs: {
        adminId: { type: DataTypes.INTEGER, allowNull: true }
    }
};

async function ensureColumns() {
    const queryInterface = sequelize.getQueryInterface();

    for (const [table, columns] of Object.entries(COLUMNS)) {
        let existing;

        try {
            existing = await queryInterface.describeTable(table);
        } catch (error) {
            console.warn(`ensureColumns: table ${table} not found, skipping.`);
            continue;
        }

        for (const [name, definition] of Object.entries(columns)) {
            if (existing[name]) continue;
            await queryInterface.addColumn(table, name, definition);
            console.log(`✅ Added column ${table}.${name}`);
        }
    }

    for (const [table, columns] of Object.entries(NULLABLE)) {
        let existing;

        try {
            existing = await queryInterface.describeTable(table);
        } catch (error) {
            continue;
        }

        for (const [name, definition] of Object.entries(columns)) {
            if (!existing[name] || existing[name].allowNull) continue;
            try {
                await queryInterface.changeColumn(table, name, definition);
                console.log(`✅ ${table}.${name} now allows empty values`);
            } catch (error) {
                console.warn(`ensureColumns: could not change ${table}.${name}:`, error.message);
            }
        }
    }
}

module.exports = ensureColumns;
