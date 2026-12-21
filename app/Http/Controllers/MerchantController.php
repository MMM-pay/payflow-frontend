<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;

class MerchantController extends Controller
{
    public function analytics(Request $request)
    {
        $merchant = $request->user();

        // Get raw cohort data: signup month and months since signup
        $cohortsRaw = DB::select("
            SELECT 
                DATE_FORMAT(s.created_at, '%Y-%m') as cohort,
                PERIOD_DIFF(
                    DATE_FORMAT(p.paid_at, '%Y%m'),
                    DATE_FORMAT(s.created_at, '%Y%m')
                ) as month_index,
                COUNT(DISTINCT s.id) as active_count
            FROM subscriptions s
            JOIN payments p ON p.subscription_id = s.id
            WHERE s.merchant_id = ?
            GROUP BY cohort, month_index
            ORDER BY cohort ASC, month_index ASC
        ", [$merchant->id]);

        // Also get initial cohort sizes
        $sizesRaw = DB::select("
            SELECT 
                DATE_FORMAT(created_at, '%Y-%m') as cohort,
                COUNT(id) as total
            FROM subscriptions
            WHERE merchant_id = ?
            GROUP BY cohort
            ORDER BY cohort ASC
        ", [$merchant->id]);

        $sizes = [];
        foreach ($sizesRaw as $row) {
            $sizes[$row->cohort] = (int) $row->total;
        }

        $cohortData = [];
        foreach ($cohortsRaw as $row) {
            $cohortData[$row->cohort][$row->month_index] = (int) $row->active_count;
        }

        return Inertia::render('Merchant/Analytics', [
            'cohorts' => $cohortData,
            'sizes' => $sizes,
        ]);
    }
}
