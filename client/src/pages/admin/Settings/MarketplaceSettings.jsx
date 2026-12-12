/* =========================================================
   MARKETPLACE SETTINGS
   Every option here is enforced by the website:
   - limits are checked when a product is posted or edited
   - guest browsing sends signed-out visitors to Login
   - product reviews hides the review form and refuses new ones
========================================================= */

const isOn = (value, fallback) => {
    if (value === undefined || value === null || value === "") return fallback;
    return value === true || value === "true";
};


function MarketplaceSettings({
    settings,
    handleChange
}) {

    const maxProductImages =
        settings?.max_product_images ?? "5";

    const maxProductPrice =
        settings?.max_product_price ?? "1000000";

    const maxProductsPerUser =
        settings?.max_products_per_user ?? "0";

    const allowProductPosting =
        isOn(settings?.allow_product_posting, true);

    const requireProductApproval =
        isOn(settings?.require_product_approval, true);

    const allowGuestBrowsing =
        isOn(settings?.allow_guest_browsing, true);

    const allowProductReviews =
        isOn(settings?.allow_product_reviews, true);


    const updateNumber = (key, value, max) => {

        if (value === "") {
            handleChange(key, "");
            return;
        }

        let number = Number(value);

        if (Number.isNaN(number) || number < 0) {
            return;
        }

        if (max && number > max) {
            number = max;
        }

        handleChange(key, String(number));
    };


    const updateBoolean = (key, value) => {
        handleChange(key, value ? "true" : "false");
    };


    const toggles = [
        {
            key: "allow_product_posting",
            label: "Allow Product Posting",
            help: "When off, sellers cannot post new products. Existing products stay online.",
            checked: allowProductPosting
        },
        {
            key: "require_product_approval",
            label: "Require Product Approval",
            help: "New products wait in Products for an administrator to approve them before buyers can see them.",
            checked: requireProductApproval
        }
    ];

    const visitorToggles = [
        {
            key: "allow_guest_browsing",
            label: "Allow Guest Browsing",
            help: "When off, visitors must sign in before they can browse products.",
            checked: allowGuestBrowsing
        },
        {
            key: "allow_product_reviews",
            label: "Allow Product Reviews",
            help: "When off, the review form is hidden on product pages and new reviews are refused.",
            checked: allowProductReviews
        }
    ];


    const renderToggle = (item) => (

        <div className="toggle-setting" key={item.key}>

            <div>
                <strong>{item.label}</strong>
                <p>{item.help}</p>
            </div>

            <label className="switch">
                <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) =>
                        updateBoolean(item.key, e.target.checked)
                    }
                />
                <span className="slider"></span>
            </label>

        </div>

    );


    return (

        <div className="settings-section marketplace-settings">

            {/* =================================================
                HEADER
            ================================================= */}

            <div className="section-header">

                <div className="section-header-content">

                    <div className="section-icon">
                        🛒
                    </div>

                    <div>

                        <h2>
                            Marketplace Settings
                        </h2>

                        <p>
                            Rules for product listings, visitors and reviews.
                            New accounts and new stores are switched on or off
                            under General Settings.
                        </p>

                    </div>

                </div>

            </div>


            {/* =================================================
                PRODUCT LIMITS
            ================================================= */}

            <div className="settings-card">

                <h3>
                    Product Limits
                </h3>

                <div className="form-group">

                    <label htmlFor="max_product_images">
                        Maximum Product Images
                    </label>

                    <input
                        id="max_product_images"
                        type="number"
                        min="1"
                        max="20"
                        value={maxProductImages}
                        onChange={(e) =>
                            updateNumber("max_product_images", e.target.value, 20)
                        }
                    />

                    <small>
                        How many pictures a seller can upload for one product (1 to 20).
                    </small>

                </div>

                <div className="form-group">

                    <label htmlFor="max_product_price">
                        Maximum Product Price (GH₵)
                    </label>

                    <input
                        id="max_product_price"
                        type="number"
                        min="0"
                        value={maxProductPrice}
                        onChange={(e) =>
                            updateNumber("max_product_price", e.target.value)
                        }
                    />

                    <small>
                        Products priced above this are refused. 0 means no limit.
                    </small>

                </div>

                <div className="form-group">

                    <label htmlFor="max_products_per_user">
                        Maximum Products Per Seller
                    </label>

                    <input
                        id="max_products_per_user"
                        type="number"
                        min="0"
                        value={maxProductsPerUser}
                        onChange={(e) =>
                            updateNumber("max_products_per_user", e.target.value)
                        }
                    />

                    <small>
                        A seller who reaches this number cannot post more products. 0 means no limit.
                    </small>

                </div>

                {toggles.map(renderToggle)}

            </div>


            {/* =================================================
                VISITORS AND REVIEWS
            ================================================= */}

            <div className="settings-card">

                <h3>
                    Visitors And Reviews
                </h3>

                {visitorToggles.map(renderToggle)}

            </div>


            {/* =================================================
                CURRENT CONFIGURATION
            ================================================= */}

            <div className="settings-info-card">

                <div className="settings-info-icon">
                    ⚙️
                </div>

                <div>

                    <strong>
                        Current Marketplace Configuration
                    </strong>

                    <p>
                        Up to <strong>{maxProductImages || 5}</strong> images per product.
                        {" "}Posting is <strong>{allowProductPosting ? "open" : "closed"}</strong>.
                        {" "}Approval is <strong>{requireProductApproval ? "required" : "not required"}</strong>.
                        {" "}Guests <strong>{allowGuestBrowsing ? "can" : "cannot"}</strong> browse.
                        {" "}Reviews are <strong>{allowProductReviews ? "on" : "off"}</strong>.
                    </p>

                </div>

            </div>

        </div>

    );
}

export default MarketplaceSettings;
