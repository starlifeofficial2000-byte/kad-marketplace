const fs = require("fs");
const path = require("path");

const {
    Permission,
    Role
} = require("../models");

/* ==========================================
   BUILT-IN PERMISSIONS
   The names the website code checks. They come
   from the roles seeder. Renaming or deleting
   one would silently break access, so only their
   description can be changed.
========================================== */

const BUILT_IN = (() => {
    try {
        const source = fs.readFileSync(
            path.join(__dirname, "../seeders/rolePermissionSeeder.js"),
            "utf8"
        );
        return new Set(
            [...source.matchAll(/name:\s*"([a-z_]+)"/g)].map((match) => match[1])
        );
    } catch (error) {
        console.error("BUILT-IN PERMISSIONS LOAD ERROR:", error.message);
        return new Set();
    }
})();

const NAME_PATTERN = /^[a-z][a-z0-9_]{2,60}$/;

const cleanName = (value) =>
    String(value || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "_");

const toJson = (permission) => {
    const json = permission.toJSON();
    json.builtIn = BUILT_IN.has(json.name);
    json.roles = (json.roles || []).map((role) => ({ id: role.id, name: role.name }));
    return json;
};

/* ==========================================
   GET ALL PERMISSIONS (with the roles that have each)
========================================== */

exports.getPermissions = async (req, res) => {

    try {

        const permissions = await Permission.findAll({
            order: [["name", "ASC"]],
            include: [
                {
                    model: Role,
                    as: "roles",
                    attributes: ["id", "name"],
                    through: { attributes: [] },
                    required: false
                }
            ]
        });

        res.json({
            success: true,
            permissions: permissions.map(toJson)
        });

    }

    catch (error) {

        res.status(500).json({
            success: false,
            message: error.message
        });

    }

};

/* ==========================================
   CREATE PERMISSION
========================================== */

exports.createPermission = async (req, res) => {

    try {

        const name = cleanName(req.body.name);
        const description = String(req.body.description || "").trim();

        if (!NAME_PATTERN.test(name)) {
            return res.status(400).json({
                success: false,
                message: "Use lowercase letters, numbers and underscores, for example approve_products."
            });
        }

        const existing = await Permission.findOne({ where: { name } });

        if (existing) {
            return res.status(400).json({
                success: false,
                message: "A permission with this name already exists."
            });
        }

        const permission = await Permission.create({ name, description });

        res.status(201).json({
            success: true,
            permission
        });

    }

    catch (error) {

        res.status(500).json({
            success: false,
            message: error.message
        });

    }

};

/* ==========================================
   UPDATE PERMISSION
========================================== */

exports.updatePermission = async (req, res) => {

    try {

        const permission = await Permission.findByPk(req.params.id);

        if (!permission) {
            return res.status(404).json({
                success: false,
                message: "Permission not found."
            });
        }

        const updates = {};

        if (req.body.description !== undefined) {
            updates.description = String(req.body.description || "").trim();
        }

        if (req.body.name !== undefined) {
            const name = cleanName(req.body.name);

            if (name !== permission.name) {

                if (BUILT_IN.has(permission.name)) {
                    return res.status(400).json({
                        success: false,
                        message: "This is a built-in permission the website relies on. Its name cannot be changed, only its description."
                    });
                }

                if (!NAME_PATTERN.test(name)) {
                    return res.status(400).json({
                        success: false,
                        message: "Use lowercase letters, numbers and underscores, for example approve_products."
                    });
                }

                const existing = await Permission.findOne({ where: { name } });

                if (existing) {
                    return res.status(400).json({
                        success: false,
                        message: "A permission with this name already exists."
                    });
                }

                updates.name = name;
            }
        }

        await permission.update(updates);

        res.json({
            success: true,
            permission
        });

    }

    catch (error) {

        res.status(500).json({
            success: false,
            message: error.message
        });

    }

};

/* ==========================================
   DELETE PERMISSION
========================================== */

exports.deletePermission = async (req, res) => {

    try {

        const permission = await Permission.findByPk(req.params.id);

        if (!permission) {
            return res.status(404).json({
                success: false,
                message: "Permission not found."
            });
        }

        if (BUILT_IN.has(permission.name)) {
            return res.status(400).json({
                success: false,
                message: "This is a built-in permission the website relies on and cannot be deleted."
            });
        }

        await permission.setRoles([]);
        await permission.destroy();

        res.json({
            success: true,
            message: "Permission deleted."
        });

    }

    catch (error) {

        res.status(500).json({
            success: false,
            message: error.message
        });

    }

};
