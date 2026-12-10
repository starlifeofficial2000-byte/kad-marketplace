const slugify = require("slugify");
const { Op } = require("sequelize");

const Category = require("../models/Category");
const Product = require("../models/Product");
const createAuditLog = require("../utils/auditLogger");

/* =========================================================
   HELPERS
========================================================= */

const toBool = (value, fallback) => {
    if (value === undefined || value === null || value === "") return fallback;
    if (typeof value === "boolean") return value;
    return ["true", "1", "yes", "on"].includes(String(value).toLowerCase());
};

const toInt = (value, fallback) => {
    const number = Number.parseInt(value, 10);
    return Number.isFinite(number) ? number : fallback;
};

const fileKey = (req, field) => {
    const file = req.files?.[field]?.[0];
    return file ? file.r2Key || file.key || file.filename || null : null;
};

const countProducts = (name) => Product.count({
    where: {
        status: "Approved",
        deleted: false,
        [Op.or]: [{ category: name }, { subcategory: name }]
    }
});

/*
 * Slugs are unique across the table, so a subcategory gets its parent's
 * slug as a prefix ("phones-apple") and a number when it still collides.
 */
async function uniqueSlug(name, parentId, excludeId = null) {
    let base = slugify(String(name), { lower: true, strict: true }) || "category";

    if (parentId) {
        const parent = await Category.findByPk(parentId, { attributes: ["slug", "name"] });
        const prefix = parent?.slug || slugify(String(parent?.name || ""), { lower: true, strict: true });
        if (prefix) base = `${prefix}-${base}`;
    }

    let slug = base;
    let counter = 2;

    // eslint-disable-next-line no-await-in-loop
    while (await Category.findOne({ where: { slug, ...(excludeId ? { id: { [Op.ne]: excludeId } } : {}) } })) {
        slug = `${base}-${counter}`;
        counter += 1;
    }

    return slug;
}

/* =========================================================
   LIST
   Public route: only active categories (and children of
   active parents). Admin route: everything.
========================================================= */

async function listCategories({ includeHidden }) {
    const categories = await Category.findAll({
        include: [{ model: Category, as: "parent" }],
        order: [["displayOrder", "ASC"], ["id", "ASC"]]
    });

    const visible = includeHidden
        ? categories
        : categories.filter((category) =>
            category.status !== false &&
            (!category.parent || category.parent.status !== false)
        );

    // Product.category stores the parent name and Product.subcategory the
    // child name. Count approved listings only.
    return Promise.all(visible.map(async (category) => ({
        ...category.toJSON(),
        productCount: await countProducts(String(category.name || ""))
    })));
}

exports.getCategories = async (req, res) => {
    try {
        res.json(await listCategories({ includeHidden: false }));
    } catch (error) {
        console.error("GET CATEGORIES ERROR:", error);
        res.status(500).json({ success: false, message: "Unable to load categories." });
    }
};

exports.getAdminCategories = async (req, res) => {
    try {
        res.json(await listCategories({ includeHidden: true }));
    } catch (error) {
        console.error("ADMIN GET CATEGORIES ERROR:", error);
        res.status(500).json({ success: false, message: "Unable to load categories." });
    }
};

/* =========================================================
   CREATE
========================================================= */

exports.createCategory = async (req, res) => {
    try {
        const body = req.body || {};
        const name = String(body.name || "").trim();

        if (!name) {
            return res.status(400).json({ success: false, message: "Category name is required." });
        }

        const parentId = toInt(body.parentId, null);

        if (parentId && !(await Category.findByPk(parentId))) {
            return res.status(400).json({ success: false, message: "Parent category not found." });
        }

        const duplicate = await Category.findOne({ where: { name, parentId: parentId || null } });

        if (duplicate) {
            return res.status(409).json({ success: false, message: "A category with this name already exists here." });
        }

        const lastOrder = await Category.max("displayOrder", { where: { parentId: parentId || null } });

        const category = await Category.create({
            name,
            slug: await uniqueSlug(name, parentId),
            parentId: parentId || null,
            featured: toBool(body.featured, false),
            homepage: toBool(body.homepage, true),
            displayOrder: toInt(body.displayOrder, (Number(lastOrder) || 0) + 1),
            status: toBool(body.status, true),
            metaTitle: body.metaTitle || null,
            metaDescription: body.metaDescription || null,
            icon: fileKey(req, "icon") || (body.icon ? String(body.icon).slice(0, 255) : null),
            image: fileKey(req, "image"),
            banner: fileKey(req, "banner")
        });

        await createAuditLog(req.user.id, "CATEGORY_CREATED", `Created category "${name}"`, req);

        res.status(201).json(category);
    } catch (error) {
        console.error("CREATE CATEGORY ERROR:", error);
        res.status(500).json({ success: false, message: "Unable to create category." });
    }
};

/* =========================================================
   UPDATE
   Renaming a category also updates the category text saved
   on existing listings, so they stay in the right place.
========================================================= */

exports.updateCategory = async (req, res) => {
    try {
        const category = await Category.findByPk(req.params.id);

        if (!category) {
            return res.status(404).json({ success: false, message: "Category not found." });
        }

        const body = req.body || {};
        const updates = {};
        const oldName = category.name;

        if (body.name !== undefined) {
            const name = String(body.name).trim();
            if (!name) return res.status(400).json({ success: false, message: "Category name is required." });
            updates.name = name;
        }

        if (body.parentId !== undefined) {
            const parentId = toInt(body.parentId, null);
            if (parentId && parentId === category.id) {
                return res.status(400).json({ success: false, message: "A category cannot be its own parent." });
            }
            if (parentId && !(await Category.findByPk(parentId))) {
                return res.status(400).json({ success: false, message: "Parent category not found." });
            }
            if (parentId && (await Category.count({ where: { parentId: category.id } }))) {
                return res.status(400).json({ success: false, message: "Move or delete this category's subcategories first." });
            }
            updates.parentId = parentId || null;
        }

        if (body.featured !== undefined) updates.featured = toBool(body.featured, category.featured);
        if (body.homepage !== undefined) updates.homepage = toBool(body.homepage, category.homepage);
        if (body.status !== undefined) updates.status = toBool(body.status, category.status);
        if (body.displayOrder !== undefined) updates.displayOrder = toInt(body.displayOrder, category.displayOrder);
        if (body.metaTitle !== undefined) updates.metaTitle = body.metaTitle || null;
        if (body.metaDescription !== undefined) updates.metaDescription = body.metaDescription || null;

        const icon = fileKey(req, "icon") || (body.icon !== undefined ? (String(body.icon).slice(0, 255) || null) : undefined);
        if (icon !== undefined) updates.icon = icon;
        if (fileKey(req, "image")) updates.image = fileKey(req, "image");
        if (fileKey(req, "banner")) updates.banner = fileKey(req, "banner");

        const nameChanged = updates.name && updates.name !== oldName;
        const parentChanged = updates.parentId !== undefined && updates.parentId !== category.parentId;

        if (nameChanged || parentChanged) {
            updates.slug = await uniqueSlug(updates.name || oldName, updates.parentId !== undefined ? updates.parentId : category.parentId, category.id);
        }

        await category.update(updates);

        if (nameChanged) {
            if (category.parentId) {
                const parent = await Category.findByPk(category.parentId, { attributes: ["name"] });
                await Product.update(
                    { subcategory: updates.name },
                    { where: { subcategory: oldName, ...(parent ? { category: parent.name } : {}) } }
                );
            } else {
                await Product.update({ category: updates.name }, { where: { category: oldName } });
            }
        }

        await createAuditLog(req.user.id, "CATEGORY_UPDATED", `Updated category "${category.name}"`, req);

        res.json(category);
    } catch (error) {
        console.error("UPDATE CATEGORY ERROR:", error);
        res.status(500).json({ success: false, message: "Unable to update category." });
    }
};

/* =========================================================
   DELETE
   Blocked while the category still has subcategories or
   listings; hide it instead.
========================================================= */

exports.deleteCategory = async (req, res) => {
    try {
        const category = await Category.findByPk(req.params.id);

        if (!category) {
            return res.status(404).json({ success: false, message: "Category not found." });
        }

        const children = await Category.count({ where: { parentId: category.id } });

        if (children) {
            return res.status(400).json({
                success: false,
                message: `This category has ${children} subcategories. Delete or move them first, or hide the category instead.`
            });
        }

        const field = category.parentId ? "subcategory" : "category";
        const listings = await Product.count({ where: { [field]: category.name, deleted: false } });

        if (listings) {
            return res.status(400).json({
                success: false,
                message: `${listings} listings use this category. Hide it instead so those listings keep working.`
            });
        }

        await category.destroy();

        await createAuditLog(req.user.id, "CATEGORY_DELETED", `Deleted category "${category.name}"`, req);

        res.json({ success: true });
    } catch (error) {
        console.error("DELETE CATEGORY ERROR:", error);
        res.status(500).json({ success: false, message: "Unable to delete category." });
    }
};
