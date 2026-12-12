import { useState } from "react";

import HeroBanners from "./HeroBanners";
import FeaturedProducts from "./FeaturedProducts";
import TrendingProducts from "./TrendingProducts";
import RecommendedProducts from "./RecommendedProducts";

import "./HomepageBuilder.css";

function HomepageBuilder() {
    const [activeTab, setActiveTab] = useState("hero");

    const tabs = [
        {
            id: "hero",
            label: "Hero Banner",
            icon: "🖼"
        },
        {
            id: "featured",
            label: "Featured",
            icon: "⭐"
        },
        {
            id: "trending",
            label: "Trending",
            icon: "⚡"
        },
        {
            id: "recommended",
            label: "Recommended",
            icon: "🚀"
        }
    ];

    const renderActiveComponent = () => {
        switch (activeTab) {
            case "hero":
                return <HeroBanners />;

            case "featured":
                return <FeaturedProducts />;

            case "trending":
                return <TrendingProducts />;

            case "recommended":
                return <RecommendedProducts />;

            default:
                return <HeroBanners />;
        }
    };

    return (
        <div className="homepage-builder">

            {/* HEADER */}
            <div className="builder-header">
                <div>
                    <h1>🏠 Homepage Builder</h1>
                    <p>
                        Manage everything that appears on the marketplace homepage.
                    </p>
                </div>
            </div>

            {/* TABS */}
            <div className="builder-tabs">

                {tabs.map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        className={
                            activeTab === tab.id
                                ? "active"
                                : ""
                        }
                        onClick={() => setActiveTab(tab.id)}
                    >
                        <span className="tab-icon">
                            {tab.icon}
                        </span>

                        {tab.label}
                    </button>
                ))}

            </div>

            {/* AUTOMATIC PROMOTIONS NOTE */}

            {activeTab !== "hero" && (
                <div className="builder-auto-note">
                    {{
                        featured: "Featured",
                        trending: "Boost",
                        recommended: "Express"
                    }[activeTab]}{" "}
                    promotions show on the homepage automatically as soon as the
                    seller's payment goes through. No approval is needed. Untick the
                    homepage box only if you need to hide one, and use the order
                    box to change its position.
                </div>
            )}

            {/* CONTENT */}
            <div className="builder-content">

                {renderActiveComponent()}

            </div>

        </div>
    );
}

export default HomepageBuilder;