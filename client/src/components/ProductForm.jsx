import { useEffect, useMemo, useState } from "react";
import api from "../config/axios";
import { ghanaLocations } from "../data/ghanaLocations";
import "./ProductForm.css";

/*
|--------------------------------------------------------------------------
| KAD MARKETPLACE - PRODUCT FORM
|--------------------------------------------------------------------------
| Main features:
| - Complete marketplace categories
| - Category + subcategory
| - Ghana regions from ghanaLocations.js
| - Cities/towns dynamically loaded from selected region
| - Product title
| - Price in GHS
| - Condition
| - Specific location
| - Description
| - 2-5 product images
| - Image previews
| - Validation
| - Multipart upload
| - Existing authentication/API structure preserved
|--------------------------------------------------------------------------
*/


/*
|--------------------------------------------------------------------------
| CATEGORY DATA
|--------------------------------------------------------------------------
*/

const CATEGORY_DATA = {}; // Kept as a compatibility constant; live category data is fetched from the backend.

/*
|--------------------------------------------------------------------------
| INITIAL FORM
|--------------------------------------------------------------------------
*/

const INITIAL_FORM = {
    title: "",
    description: "",
    price: "",
    category: "",
    subcategory: "",
    condition: "Used",
    region: "",
    city: "",
    location: ""
};


/*
|--------------------------------------------------------------------------
| PRODUCT FORM
|--------------------------------------------------------------------------
*/

function ProductForm() {

    const [form, setForm] = useState(INITIAL_FORM);

    const [categoryRows, setCategoryRows] = useState([]);

    const [categoriesLoading, setCategoriesLoading] = useState(true);

    const [images, setImages] = useState([]);

    /* Maximum images per product, set by the admin in Settings */
    const [maxImages, setMaxImages] = useState(5);

    useEffect(() => {
        let active = true;
        api.get("/settings/public")
            .then((response) => {
                const value = Number(response.data?.settings?.max_product_images);
                if (active && Number.isFinite(value) && value > 0) {
                    setMaxImages(value);
                }
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, []);

    const [previews, setPreviews] = useState([]);

    const [loading, setLoading] = useState(false);

    const [error, setError] = useState("");

    const [success, setSuccess] = useState("");


    useEffect(() => {
        let active = true;
        api.get("/categories")
            .then((response) => {
                const rows = Array.isArray(response.data) ? response.data : (Array.isArray(response.data?.categories) ? response.data.categories : []);
                if (active) setCategoryRows(rows.filter((row) => row && row.status !== "inactive" && row.status !== "Inactive"));
            })
            .catch((error) => {
                console.error("LOAD DATABASE CATEGORIES ERROR:", error.response?.data || error.message);
                if (active) setCategoryRows([]);
            })
            .finally(() => { if (active) setCategoriesLoading(false); });
        return () => { active = false; };
    }, []);

    /*
    |--------------------------------------------------------------------------
    | AUTH CHECK
    |--------------------------------------------------------------------------
    */

    useEffect(() => {

        const token = localStorage.getItem("token");

        if (!token) {

            setError(
                "Please login before creating a listing."
            );

        }

    }, []);


    /*
    |--------------------------------------------------------------------------
    | SUBCATEGORIES
    |--------------------------------------------------------------------------
    */

    const parentCategory = useMemo(() => categoryRows.find((row) => !row.parentId && String(row.name).toLowerCase() === String(form.category).toLowerCase()), [categoryRows, form.category]);

    const parentCategories = useMemo(() => categoryRows.filter((row) => !row.parentId), [categoryRows]);

    const subcategories = useMemo(() => {
        if (!parentCategory) return [];
        return categoryRows.filter((row) => String(row.parentId) === String(parentCategory.id));
    }, [categoryRows, parentCategory]);


    /*
    |--------------------------------------------------------------------------
    | GHANA CITIES / TOWNS
    |--------------------------------------------------------------------------
    | IMPORTANT:
    | We now use the existing ghanaLocations.js.
    | There is NO second location database here.
    |--------------------------------------------------------------------------
    */

    const cities = useMemo(() => {

        if (!form.region) {

            return [];

        }

        return ghanaLocations[form.region] || [];

    }, [form.region]);


    /*
    |--------------------------------------------------------------------------
    | REGIONS
    |--------------------------------------------------------------------------
    */

    const regions = useMemo(() => {

        return Object.keys(ghanaLocations);

    }, []);


    /*
    |--------------------------------------------------------------------------
    | NORMALIZE CITY LIST
    |--------------------------------------------------------------------------
    | Removes accidental duplicate cities while preserving order.
    |--------------------------------------------------------------------------
    */

    const uniqueCities = useMemo(() => {

        return [
            ...new Set(cities)
        ];

    }, [cities]);


    /*
    |--------------------------------------------------------------------------
    | HANDLE NORMAL INPUT
    |--------------------------------------------------------------------------
    */

    const handleChange = (e) => {

        const {
            name,
            value
        } = e.target;

        setForm((previous) => ({

            ...previous,

            [name]: value

        }));

        setError("");

        setSuccess("");

    };


    /*
    |--------------------------------------------------------------------------
    | CATEGORY CHANGE
    |--------------------------------------------------------------------------
    */

    const handleCategoryChange = (e) => {

        const category = e.target.value;

        setForm((previous) => ({

            ...previous,

            category,

            subcategory: ""

        }));

        setError("");

        setSuccess("");

    };


    /*
    |--------------------------------------------------------------------------
    | REGION CHANGE
    |--------------------------------------------------------------------------
    */

    const handleRegionChange = (e) => {

        const region = e.target.value;

        setForm((previous) => ({

            ...previous,

            region,

            city: ""

        }));

        setError("");

        setSuccess("");

    };


    /*
    |--------------------------------------------------------------------------
    | IMAGE SELECTION
    |--------------------------------------------------------------------------
    */

    const handleImageChange = (e) => {

        const selectedFiles = Array.from(
            e.target.files || []
        );

        if (!selectedFiles.length) {

            return;

        }

        setError("");

        setSuccess("");


        const availableSlots =
            maxImages - images.length;


        if (availableSlots <= 0) {

            setError(
                `You can upload a maximum of ${maxImages} images.`
            );

            e.target.value = "";

            return;

        }


        const filesToAdd =
            selectedFiles.slice(
                0,
                availableSlots
            );


        const validTypes = [
            "image/jpeg",
            "image/jpg",
            "image/png",
            "image/webp"
        ];


        const invalidFile =
            filesToAdd.find((file) => {

                return (
                    !validTypes.includes(file.type) ||
                    file.size > 5 * 1024 * 1024
                );

            });


        if (invalidFile) {

            setError(
                "Images must be JPG, JPEG, PNG or WEBP and each image must be below 5MB."
            );

            e.target.value = "";

            return;

        }


        const newPreviews =
            filesToAdd.map((file) => {

                return URL.createObjectURL(file);

            });


        setImages((previous) => [

            ...previous,

            ...filesToAdd

        ]);


        setPreviews((previous) => [

            ...previous,

            ...newPreviews

        ]);


        e.target.value = "";

    };


    /*
    |--------------------------------------------------------------------------
    | REMOVE IMAGE
    |--------------------------------------------------------------------------
    */

    const removeImage = (index) => {

        setImages((previous) => {

            return previous.filter(
                (_, imageIndex) =>
                    imageIndex !== index
            );

        });


        setPreviews((previous) => {

            const previewToRemove =
                previous[index];


            if (previewToRemove) {

                URL.revokeObjectURL(
                    previewToRemove
                );

            }


            return previous.filter(
                (_, imageIndex) =>
                    imageIndex !== index
            );

        });


        setError("");

    };


    /*
    |--------------------------------------------------------------------------
    | VALIDATE FORM
    |--------------------------------------------------------------------------
    */

    const validateForm = () => {

        if (!form.title.trim()) {

            return "Please enter a product title.";

        }


        if (!form.category) {

            return "Please select a category.";

        }


        if (!form.subcategory) {

            return "Please select a subcategory.";

        }


        if (!form.price) {

            return "Please enter a price.";

        }


        const numericPrice =
            Number(form.price);


        if (
            !Number.isFinite(numericPrice) ||
            numericPrice <= 0
        ) {

            return "Please enter a valid price.";

        }


        if (!form.condition) {

            return "Please select the product condition.";

        }


        if (!form.region) {

            return "Please select a region.";

        }


        if (!form.city) {

            return "Please select a city or town.";

        }


        if (!form.location.trim()) {

            return "Please enter the specific location.";

        }


        if (!form.description.trim()) {

            return "Please enter a product description.";

        }


        if (
            form.description.trim().length < 20
        ) {

            return (
                "Description must contain at least 20 characters."
            );

        }


        if (images.length < Math.min(2, maxImages)) {

            return (
                maxImages >= 2
                    ? "Please upload at least 2 product images."
                    : "Please upload a product image."
            );

        }


        if (images.length > maxImages) {

            return (
                `You can upload a maximum of ${maxImages} images.`
            );

        }


        return null;

    };


    /*
    |--------------------------------------------------------------------------
    | SUBMIT PRODUCT
    |--------------------------------------------------------------------------
    */

    const handleSubmit = async (e) => {

        e.preventDefault();


        setError("");

        setSuccess("");


        const token =
            localStorage.getItem("token");


        if (!token) {

            setError(
                "Your session has expired. Please login again."
            );

            return;

        }


        const validationError =
            validateForm();


        if (validationError) {

            setError(validationError);

            return;

        }


        try {

            setLoading(true);


            const formData =
                new FormData();


            /*
            |--------------------------------------------------------------------------
            | BASIC PRODUCT INFORMATION
            |--------------------------------------------------------------------------
            */

            formData.append(
                "title",
                form.title.trim()
            );


            formData.append(
                "description",
                form.description.trim()
            );


            formData.append(
                "price",
                String(
                    Number(form.price)
                )
            );


            /*
            |--------------------------------------------------------------------------
            | CATEGORY
            |--------------------------------------------------------------------------
            */

            formData.append(
                "category",
                form.category
            );


            formData.append(
                "subcategory",
                form.subcategory
            );


            /*
            |--------------------------------------------------------------------------
            | CONDITION
            |--------------------------------------------------------------------------
            */

            formData.append(
                "condition",
                form.condition
            );


            /*
            |--------------------------------------------------------------------------
            | LOCATION
            |--------------------------------------------------------------------------
            */

            formData.append(
                "region",
                form.region
            );


            formData.append(
                "city",
                form.city
            );


            formData.append(
                "location",
                form.location.trim()
            );


            /*
            |--------------------------------------------------------------------------
            | IMAGES
            |--------------------------------------------------------------------------
            */

            images.forEach((image) => {

                formData.append(
                    "images",
                    image
                );

            });


            /*
            |--------------------------------------------------------------------------
            | API REQUEST
            |--------------------------------------------------------------------------
            */

            const response =
                await api.post(
                    "/products",
                    formData,
                    {
                        headers: {
                            Authorization:
                                `Bearer ${token}`
                        }
                    }
                );


            /*
            |--------------------------------------------------------------------------
            | API RESPONSE VALIDATION
            |--------------------------------------------------------------------------
            */

            if (
                response.data?.success === false
            ) {

                throw new Error(
                    response.data?.message ||
                    "Unable to create listing."
                );

            }


            /*
            |--------------------------------------------------------------------------
            | SUCCESS
            |--------------------------------------------------------------------------
            */

            setSuccess(
                response.data?.message ||
                "Product submitted successfully."
            );


            /*
            |--------------------------------------------------------------------------
            | RESET FORM
            |--------------------------------------------------------------------------
            */

            setForm({
                ...INITIAL_FORM
            });


            /*
            |--------------------------------------------------------------------------
            | CLEAN PREVIEWS
            |--------------------------------------------------------------------------
            */

            previews.forEach((preview) => {

                URL.revokeObjectURL(
                    preview
                );

            });


            setImages([]);

            setPreviews([]);


            /*
            |--------------------------------------------------------------------------
            | SCROLL TO MESSAGE
            |--------------------------------------------------------------------------
            */

            window.scrollTo({

                top: 0,

                behavior: "smooth"

            });

        }
        catch (error) {

            console.error(
                "PRODUCT SUBMISSION ERROR:",
                error.response?.data ||
                error.message ||
                error
            );


            const message =
                error.response?.data?.message ||
                error.message ||
                "Unable to submit product.";


            setError(message);

        }
        finally {

            setLoading(false);

        }

    };


    /*
    |--------------------------------------------------------------------------
    | CLEANUP PREVIEW URLS
    |--------------------------------------------------------------------------
    */

    useEffect(() => {

        return () => {

            previews.forEach((preview) => {

                URL.revokeObjectURL(
                    preview
                );

            });

        };

    }, []);


    /*
    |--------------------------------------------------------------------------
    | RENDER
    |--------------------------------------------------------------------------
    */

    return (

        <form
            className="product-form"
            onSubmit={handleSubmit}
        >


            {/* =========================================================
               ERROR MESSAGE
            ========================================================= */}

            {error && (

                <div
                    className="product-form-message error"
                    role="alert"
                >
                    {error}
                </div>

            )}


            {/* =========================================================
               SUCCESS MESSAGE
            ========================================================= */}

            {success && (

                <div
                    className="product-form-message success"
                    role="status"
                >
                    {success}
                </div>

            )}


            {/* =========================================================
               PRODUCT INFORMATION
            ========================================================= */}

            <div className="form-section">

                <div className="form-section-header">

                    <h2>
                        Product Information
                    </h2>

                    <p>
                        Provide accurate information about
                        the item you are selling.
                    </p>

                </div>


                <div className="form-grid">


                    {/* PRODUCT TITLE */}

                    <div className="form-group full-width">

                        <label htmlFor="title">
                            Product Title *
                        </label>

                        <input
                            id="title"
                            name="title"
                            type="text"
                            value={form.title}
                            onChange={handleChange}
                            placeholder="e.g. Samsung Galaxy S24 Ultra"
                            maxLength={150}
                            disabled={loading}
                            required
                        />

                    </div>


                    {/* CATEGORY */}

                    <div className="form-group">

                        <label htmlFor="category">
                            Category *
                        </label>

                        <select
                            id="category"
                            name="category"
                            value={form.category}
                            onChange={handleCategoryChange}
                            disabled={loading || categoriesLoading || parentCategories.length === 0}
                            required
                        >

                            <option value="">
                                {categoriesLoading ? "Loading categories…" : "Select Category"}
                            </option>


                            {parentCategories.map((category) => (
                                <option key={category.id} value={category.name}>{category.name}</option>
                            ))}

                        </select>

                    </div>


                    {/* SUBCATEGORY */}

                    <div className="form-group">

                        <label htmlFor="subcategory">
                            Subcategory *
                        </label>

                        <select
                            id="subcategory"
                            name="subcategory"
                            value={form.subcategory}
                            onChange={handleChange}
                            disabled={
                                loading ||
                                !form.category
                            }
                            required
                        >

                            <option value="">

                                {form.category
                                    ? "Select Subcategory"
                                    : "Select Category First"}

                            </option>


                            {subcategories.map((subcategory) => (
                                <option key={subcategory.id} value={subcategory.name}>{subcategory.name}</option>
                            ))}

                        </select>

                    </div>


                    {/* CONDITION */}

                    <div className="form-group">

                        <label htmlFor="condition">
                            Condition *
                        </label>

                        <select
                            id="condition"
                            name="condition"
                            value={form.condition}
                            onChange={handleChange}
                            disabled={loading}
                            required
                        >

                            <option value="New">
                                New
                            </option>

                            <option value="Used">
                                Used
                            </option>

                        </select>

                    </div>


                    {/* PRICE */}

                    <div className="form-group">

                        <label htmlFor="price">
                            Price (GHS) *
                        </label>

                        <input
                            id="price"
                            name="price"
                            type="number"
                            min="0"
                            step="0.01"
                            value={form.price}
                            onChange={handleChange}
                            placeholder="0.00"
                            disabled={loading}
                            required
                        />

                    </div>

                </div>

            </div>


            {/* =========================================================
               LOCATION
            ========================================================= */}

            <div className="form-section">

                <div className="form-section-header">

                    <h2>
                        Location
                    </h2>

                    <p>
                        Select the correct Ghana region and
                        city/town for your listing.
                    </p>

                </div>


                <div className="form-grid">


                    {/* REGION */}

                    <div className="form-group">

                        <label htmlFor="region">
                            Region *
                        </label>

                        <select
                            id="region"
                            name="region"
                            value={form.region}
                            onChange={handleRegionChange}
                            disabled={loading}
                            required
                        >

                            <option value="">
                                Select Region
                            </option>


                            {regions.map((region) => (

                                <option
                                    key={region}
                                    value={region}
                                >
                                    {region}
                                </option>

                            ))}

                        </select>

                    </div>


                    {/* CITY */}

                    <div className="form-group">

                        <label htmlFor="city">
                            City / Town *
                        </label>

                        <select
                            id="city"
                            name="city"
                            value={form.city}
                            onChange={handleChange}
                            disabled={
                                loading ||
                                !form.region
                            }
                            required
                        >

                            <option value="">

                                {form.region
                                    ? "Select City / Town"
                                    : "Select Region First"}

                            </option>


                            {uniqueCities.map((city) => (

                                <option
                                    key={city}
                                    value={city}
                                >
                                    {city}
                                </option>

                            ))}

                        </select>

                    </div>


                    {/* SPECIFIC LOCATION */}

                    <div className="form-group full-width">

                        <label htmlFor="location">
                            Specific Location *
                        </label>

                        <input
                            id="location"
                            name="location"
                            type="text"
                            value={form.location}
                            onChange={handleChange}
                            placeholder="e.g. Adum, Kumasi"
                            maxLength={150}
                            disabled={loading}
                            required
                        />

                    </div>

                </div>

            </div>


            {/* =========================================================
               DESCRIPTION
            ========================================================= */}

            <div className="form-section">

                <div className="form-section-header">

                    <h2>
                        Description
                    </h2>

                    <p>
                        Give buyers enough information to
                        understand your listing.
                    </p>

                </div>


                <div className="form-group full-width">

                    <label htmlFor="description">
                        Product Description *
                    </label>


                    <textarea
                        id="description"
                        name="description"
                        value={form.description}
                        onChange={handleChange}
                        placeholder="Describe the product, its condition, features, specifications and anything buyers should know..."
                        rows={7}
                        maxLength={3000}
                        disabled={loading}
                        required
                    />


                    <div className="character-count">

                        {form.description.length}/3000

                    </div>

                </div>

            </div>


            {/* =========================================================
               IMAGES
            ========================================================= */}

            <div className="form-section">

                <div className="form-section-header">

                    <h2>
                        Product Images
                    </h2>

                    <p>
                        Upload clear photos of the actual
                        product. Minimum {Math.min(2, maxImages)} and maximum {maxImages} images.
                    </p>

                </div>


                <div className="image-upload-area">

                    <label
                        htmlFor="product-images"
                        className="image-upload-box"
                    >

                        <div className="upload-icon">
                            📷
                        </div>

                        <strong>
                            Upload Product Images
                        </strong>

                        <span>
                            JPG, PNG or WEBP • Maximum 5MB each
                        </span>

                        <small>
                            {images.length}/{maxImages} images selected
                        </small>

                    </label>


                    <input
                        id="product-images"
                        type="file"
                        accept="image/jpeg,image/jpg,image/png,image/webp"
                        multiple
                        onChange={handleImageChange}
                        disabled={
                            loading ||
                            images.length >= maxImages
                        }
                        hidden
                    />

                </div>


                {/* IMAGE PREVIEWS */}

                {previews.length > 0 && (

                    <div className="image-preview-grid">

                        {previews.map(
                            (preview, index) => (

                                <div
                                    className="image-preview"
                                    key={`${preview}-${index}`}
                                >

                                    <img
                                        src={preview}
                                        alt={`Product preview ${index + 1}`}
                                    />


                                    <span className="image-number">

                                        {index + 1}

                                    </span>


                                    <button
                                        type="button"
                                        className="remove-image"
                                        onClick={() =>
                                            removeImage(index)
                                        }
                                        disabled={loading}
                                        aria-label={`Remove image ${index + 1}`}
                                    >

                                        ×

                                    </button>

                                </div>

                            )
                        )}

                    </div>

                )}

            </div>


            {/* =========================================================
               APPROVAL NOTICE
            ========================================================= */}

            <div className="product-approval-notice">

                <div className="notice-icon">
                    ✓
                </div>


                <div>

                    <strong>
                        Listing Approval
                    </strong>

                    <p>
                        Your listing will be submitted for
                        marketplace processing according to
                        the current marketplace approval settings.
                    </p>

                </div>

            </div>


            {/* =========================================================
               SUBMIT
            ========================================================= */}

            <div className="product-form-actions">

                <button
                    type="submit"
                    className="product-submit-button"
                    disabled={loading}
                >

                    {loading ? (

                        <>

                            <span className="submit-spinner"></span>

                            Submitting...

                        </>

                    ) : (

                        <>

                            Publish Listing

                            <span>
                                →
                            </span>

                        </>

                    )}

                </button>

            </div>

        </form>

    );

}


export default ProductForm;