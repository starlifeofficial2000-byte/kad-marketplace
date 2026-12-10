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
}

module.exports = ensureColumns;
