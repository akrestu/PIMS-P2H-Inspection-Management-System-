<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Vendor extends Model
{
    protected $fillable = ['nama', 'kode', 'pic', 'no_hp'];

    /** Kode untuk nomor register; bila belum diisi, singkatan nama (tanpa PT/CV). */
    public function kodeRegister(): string
    {
        if (filled($this->kode)) {
            return strtoupper($this->kode);
        }

        $words = collect(preg_split('/[^A-Za-z0-9]+/', $this->nama))
            ->filter()
            ->reject(fn ($w) => in_array(strtoupper($w), ['PT', 'CV', 'UD', 'TBK'], true));

        $kode = $words->count() > 1
            ? $words->map(fn ($w) => $w[0])->implode('')
            : substr((string) $words->first(), 0, 3);

        return strtoupper($kode ?: 'VND');
    }

    public function units(): HasMany
    {
        return $this->hasMany(Unit::class);
    }
}
