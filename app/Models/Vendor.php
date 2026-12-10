<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Vendor extends Model
{
    protected $fillable = ['nama', 'pic', 'no_hp'];

    public function units(): HasMany
    {
        return $this->hasMany(Unit::class);
    }
}
