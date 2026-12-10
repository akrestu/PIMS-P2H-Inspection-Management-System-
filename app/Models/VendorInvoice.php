<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VendorInvoice extends Model
{
    protected $fillable = ['vendor_id', 'periode', 'no_invoice', 'nominal', 'catatan', 'updated_by'];

    protected $casts = ['nominal' => 'decimal:2'];

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }
}
